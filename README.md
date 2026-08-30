# weak_app

Windows 11 上で動作する `llama.cpp` の `llama-server` と、同一LAN内の iPhone から HTTP 通信する React Native（Expo）アプリです。

- Author: **dev**
- Client: React Native / Expo / TypeScript
- Expo SDK: 57
- React Native: 0.86
- Target: iOS 26 build environment / iPhone SE (2nd generation)
- Speech: `expo-speech`（iOSではAVSpeechSynthesizerを利用）
- Server endpoint: `POST /completion`
- Model: `TinySwallow-1.5B-Instruct-Q5_K_M.gguf`

## 機能

- 複数行テキスト入力
- TinySwallow による「丁寧で柔らかい表現」への変換
- 60秒タイムアウト
- 待機中 / 変換中 / 完了 / エラー表示
- 通信中のボタン無効化とローディング表示
- 変換完了時の自動読み上げ
- 任意の再読み上げ
- 日本語 `ja-JP` 読み上げ
- 読み上げ速度 0.40〜0.80 のスライダー
- Windows PC のIPアドレス・ポートをアプリ内設定画面から変更
- `/health` を使ったサーバー接続確認
- 接続設定と読み上げ速度を端末へ保存
- Safe Area対応（iPhone SEを含む画面端の重なりを回避）

## 1. Windows側: llama.cppサーバー

### 前提

`llama-server.exe` と次のモデルを用意します。

```text
TinySwallow-1.5B-Instruct-Q5_K_M.gguf
```

### PowerShellで起動

例:

```powershell
cd C:\llama.cpp\build\bin\Release

.\llama-server.exe `
  -m "C:\models\TinySwallow-1.5B-Instruct-Q5_K_M.gguf" `
  --host 0.0.0.0 `
  --port 8080
```

アプリ側からリクエストごとに以下を送ります。

```json
{
  "prompt": "system: ...\nuser: ...\nassistant:",
  "n_predict": 256,
  "temperature": 0.7,
  "top_p": 0.9,
  "stream": false
}
```

### Windowsファイアウォール

PowerShellを管理者として開き、PrivateネットワークでTCP 8080を許可します。

```powershell
New-NetFirewallRule `
  -DisplayName "llama.cpp 8080" `
  -Direction Inbound `
  -Protocol TCP `
  -LocalPort 8080 `
  -Action Allow `
  -Profile Private
```

PCのIPアドレス確認:

```powershell
ipconfig
```

通常は `192.168.x.x` や `10.x.x.x` のIPv4アドレスを使用します。

> HTTP通信は暗号化されません。8080番ポートをインターネットへ公開せず、信頼できるローカルLAN内だけで利用してください。

## 2. Windows側: アプリ開発環境

Expo SDK 57 は Node.js 22.13.x 以上の環境を推奨します。

```powershell
git clone https://github.com/SagaK-dev/weak_app.git
cd weak_app
npm install
```

環境変数を使う場合:

```powershell
Copy-Item .env.example .env
```

`.env`:

```dotenv
EXPO_PUBLIC_LLAMA_HOST=192.168.1.100
EXPO_PUBLIC_LLAMA_PORT=8080
EXPO_PUBLIC_SPEECH_RATE=0.55
```

これらは初回の既定値です。アプリの「設定」画面で変更した内容が優先され、端末内のAsyncStorageへ保存されます。

## 3. iOS 26向けビルド

Expo SDK 57 は React Native 0.86 系で、iOS側は Xcode 26.4+ のビルド環境に対応します。WindowsではXcodeを直接実行できないため、iOSネイティブビルドには EAS Build を利用します。

```powershell
npm install -g eas-cli
eas login
eas build:configure
eas build --platform ios --profile development
```

開発ビルドをiPhoneへ導入した後:

```powershell
npm start
```

iPhoneとWindows PCは同じWi-Fi/LANへ接続してください。

## 4. アプリ初期設定

1. アプリ右上の「設定」を開く
2. Windows PCのIPv4アドレスを入力
3. ポートを `8080` にする
4. 「接続を確認」でサーバー応答を確認
5. 「設定を保存」
6. 文章を入力して「変換」

接続先例:

```text
http://192.168.1.100:8080/completion
```

## 5. プロンプト

アプリは次のsystemプロンプトを固定で使用します。

```text
あなたは入力された文章をより丁寧で柔らかい表現に変換する専門家です。命令形は避け、敬体（です・ます調）を使い、相手への配慮を感じさせる文章に書き換えてください。変換後のテキストのみを出力してください。
```

実際の `prompt` は以下の形式です。

```text
system: <system prompt>
user: <ユーザー入力>
assistant:
```

## 6. エラー時の確認

### サーバーへ接続できない

- `llama-server.exe` が起動中か
- `--host 0.0.0.0` で起動しているか
- PCとiPhoneが同一LANか
- アプリのIPアドレスが正しいか
- WindowsファイアウォールでTCP 8080が許可されているか
- Wi-Fiルーターで端末間通信（AP isolation）が禁止されていないか

### 60秒でタイムアウトする

- Windows側CPU/GPU使用率を確認
- モデルのロードが完了しているか確認
- llama.cpp のコンソールログを確認
- その後「変換」を再度実行

### 読み上げ音が出ない

iOS実機では `expo-speech` が消音モード時に音を出さないことがあります。iPhoneの消音設定と音量を確認してください。

## 7. iOSのローカルHTTP

`app.json` では次を設定しています。

- `NSLocalNetworkUsageDescription`
- `NSAppTransportSecurity.NSAllowsLocalNetworking = true`

任意の外部HTTP通信を全面許可するのではなく、ローカルネットワーク用途に限定した設定です。

## 8. 品質チェック

```powershell
npm run typecheck
npx expo install --check
npx expo export --platform ios --output-dir dist
```

GitHub Actionsでも同じTypeScriptチェックとiOS向けJavaScript bundle生成を行います。

## 主要ファイル

```text
App.tsx
app.json
package.json
index.ts
tsconfig.json
eas.json
.env.example
src/
  components/
    ActionButton.tsx
    StatusIndicator.tsx
  lib/
    llama.ts
    settings.ts
.github/
  workflows/
    ci.yml
```
