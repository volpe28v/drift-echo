# DRIFT ECHO

ラジコン・ドリフトの走りを、残像や擬似追走として映像化するブラウザアプリです。

https://volpe28v.github.io/drift-echo/

## 使い方

1. 動画ファイルを選択します。
2. 車体の中央をタップするか、ドラッグで車体全体を囲みます。
3. 表示モードと残像の設定を選び、「走りを描く」を押します。
4. 完成後、「動画を保存」からMP4を保存します。

残像モードでは、走りの余韻を複数の車体で描きます。擬似追走モードでは、少し前の自分の走りを後続車として表示します。

## プライバシー

動画の解析と書き出しはブラウザ内で行います。動画ファイルは外部サーバーへ送信しません。

## 動作環境

最新版のChromeまたはSafariでの利用を推奨します。動画形式やブラウザによっては、MP4書き出しや元動画の音声保持に対応しない場合があります。

音声トラックがAACのMOV・MP4では、加工映像の書き出し後に元の音声を端末内で合成します。

## 開発

`src/` を編集した後、次のコマンドで確認用の単一HTML版（`outputs/drift-dna.html`）を生成します。

```bash
npm ci
npm run build
```

公開用のGitHub Pagesのファイル（`docs/`）は、公開するときだけ次のコマンドで生成します。

```bash
npm run build:release
```

`npm test` で、車体の追跡、ズームの維持時間、煙の減衰を合成フレームで確認できます。

音声合成には [Mediabunny 1.66.5（MPL-2.0）](https://www.npmjs.com/package/mediabunny/v/1.66.5) を同梱しています。

生成先：

- `outputs/drift-dna.html` — 単一HTML版
- `docs/index.html` — GitHub Pages公開版
