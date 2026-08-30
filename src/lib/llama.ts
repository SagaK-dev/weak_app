import { buildCompletionUrl } from './settings';

const SYSTEM_PROMPT =
  'あなたは入力された文章をより丁寧で柔らかい表現に変換する専門家です。命令形は避け、敬体（です・ます調）を使い、相手への配慮を感じさせる文章に書き換えてください。変換後のテキストのみを出力してください。';

const REQUEST_TIMEOUT_MS = 60_000;

export type LlamaErrorCode =
  | 'timeout'
  | 'network'
  | 'http'
  | 'invalid_response'
  | 'configuration';

export class LlamaClientError extends Error {
  constructor(
    public readonly code: LlamaErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'LlamaClientError';
  }
}

type CompletionResponse = {
  content?: unknown;
  completion?: unknown;
  choices?: Array<{ text?: unknown }>;
};

function buildPrompt(userText: string): string {
  return [
    `system: ${SYSTEM_PROMPT}`,
    `user: ${userText.trim()}`,
    'assistant:',
  ].join('\n');
}

function extractText(data: CompletionResponse): string {
  const candidates = [
    data.content,
    data.completion,
    data.choices?.[0]?.text,
  ];

  const content = candidates.find(
    (value): value is string => typeof value === 'string' && value.trim().length > 0,
  );

  if (!content) {
    throw new LlamaClientError(
      'invalid_response',
      'サーバーから有効な変換結果を取得できませんでした。',
    );
  }

  // モデルが先頭に "assistant:" を付けた場合だけ除去します。
  return content
    .trim()
    .replace(/^assistant\s*[:：]\s*/i, '')
    .trim();
}

export async function requestPoliteRewrite(params: {
  serverHost: string;
  serverPort: string;
  inputText: string;
}): Promise<string> {
  const { serverHost, serverPort, inputText } = params;

  if (!serverHost.trim()) {
    throw new LlamaClientError(
      'configuration',
      '設定画面でWindows PCのIPアドレスを入力してください。',
    );
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const url = buildCompletionUrl(serverHost, serverPort);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        prompt: buildPrompt(inputText),
        n_predict: 256,
        temperature: 0.7,
        top_p: 0.9,
        stream: false,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new LlamaClientError(
        'http',
        `サーバーがHTTP ${response.status}を返しました。llama.cppのログを確認してください。`,
      );
    }

    let data: CompletionResponse;
    try {
      data = (await response.json()) as CompletionResponse;
    } catch {
      throw new LlamaClientError(
        'invalid_response',
        'サーバー応答をJSONとして読み取れませんでした。',
      );
    }

    return extractText(data);
  } catch (error) {
    if (error instanceof LlamaClientError) {
      throw error;
    }

    if (error instanceof Error && error.name === 'AbortError') {
      throw new LlamaClientError(
        'timeout',
        '60秒以内に応答がありませんでした。PC側の負荷を確認して、もう一度お試しください。',
      );
    }

    throw new LlamaClientError(
      'network',
      'Windows PCのllama.cppサーバーに接続できません。サーバー起動、IPアドレス、同一LAN、Windowsファイアウォールを確認してください。',
    );
  } finally {
    clearTimeout(timeoutId);
  }
}
