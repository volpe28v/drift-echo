const uiStrings = {
  language: ["表示言語", "Language"],
  pageTitle: ["DRIFT ECHO — ローカル動画解析", "DRIFT ECHO — RC Drift Video Editor"],
  description: ["ラジコンのドリフトを、煙や残像で演出。走った軌跡を、あなただけの作品に。", "Add smoke and afterimages to your RC drift videos. Turn your driving line into a work of art."],
  socialAlt: ["DRIFT ECHOの筆文字を、かすれて消える墨の軌跡が包む", "The DRIFT ECHO wordmark surrounded by a fading ink trail"],
  previousVideo: ["前回の動画を見る", "View previous video"],
  replaceVideo: ["動画を選び直す", "Choose another video"],
  editVideo: ["動画を編集", "Edit video"],
  coverAlt: ["かすれて消える墨のカーブ", "A curved ink trail fading away"],
  tagline: ["走った軌跡を、あなただけの作品に。", "Turn your driving line into a work of art."],
  workSteps: ["作成の工程", "Creation stages"],
  prepare: ["準備", "Prepare"],
  render: ["描画", "Render"],
  liveEffects: ["描画中も演出を変えられます", "You can switch effects while rendering"],
  smoke: ["煙", "Smoke"],
  trail: ["残像", "Trail"],
  strobe: ["ストロボ", "Strobe"],
  chase: ["追走", "Chase"],
  selectFrame: ["車体を選ぶ位置", "Car selection frame"],
  tilt: ["傾き補正（任意）", "Camera tilt (optional)"],
  noTilt: ["0度（補正なし）", "0° (no correction)"],
  tiltHint: ["斜めから撮った動画は、緑の枠が車体に沿うように調整できます。", "For angled footage, adjust the tilt until the green box fits the car."],
  recentEdit: ["前回の編集が見つかりました", "Previous edit found"],
  restoreEdit: ["前回の設定を使う", "Use previous settings"],
  freshEdit: ["最初から設定", "Start fresh"],
  uploadHint: ["カメラを固定し、車体が見えるように撮った動画がおすすめです。", "For best results, keep the camera still and the car in view."],
  chooseVideo: ["動画を選ぶ", "Choose video"],
  privacy: ["動画は端末内で処理されます。", "Your video is processed on your device."],
  create: ["走りを描く", "Create video"],
  remake: ["この設定で作り直す", "Render with these settings"],
  whiteSmoke: ["白煙", "White smoke"],
  dust: ["砂ぼこり", "Dust"],
  createWith: ["{0}で作成", "Create with {0}"],
  defaultEffect: ["白煙で作成", "Create with white smoke"],
  changeEffect: ["演出を変える", "Change effect"],
  effectModes: ["表示モード", "Effects"],
  trailLength: ["残像の長さ", "Trail length"],
  trailDensity: ["残像の密度", "Trail density"],
  carLengths: ["車体 {0} 台分", "{0} car lengths"],
  trailDefault: ["車体 6 台分", "6 car lengths"],
  strobeDefault: ["車体 8 台分", "8 car lengths"],
  veryFaint: ["極薄", "Extra faint"],
  quiteFaint: ["かなり薄い", "Very faint"],
  faint: ["薄い", "Faint"],
  normal: ["標準", "Standard"],
  dense: ["濃い", "Dense"],
  sequence: ["連続写真", "Photo sequence"],
  duration: ["残る時間", "Persistence"],
  seconds: ["{0} 秒", "{0} s"],
  durationDefault: ["5 秒", "5 s"],
  chaseCount: ["追走車の台数", "Chase cars"],
  chaseDelay: ["追走遅延", "Chase interval"],
  cars: ["{0} 台", "{0}"],
  oneCar: ["1 台", "1"],
  interval: ["{0} 秒間隔", "Every {0} s"],
  intervalDefault: ["0.4 秒間隔", "Every 0.4 s"],
  smokeColor: ["煙の色", "Smoke color"],
  rallyDust: ["ラリー（砂ぼこり）", "Rally dust"],
  smokeVolume: ["煙の量", "Smoke amount"],
  smokeSensitivity: ["煙の出やすさ", "Smoke sensitivity"],
  autoZoom: ["自動拡大", "Auto zoom"],
  onboardCuts: ["車載カットを差し込む", "Insert onboard shots"],
  analysis: ["走行の分析", "Driving analysis"],
  vectorLegend: ["検出表示の凡例", "Tracking legend"],
  heading: ["前方", "Car heading"],
  travel: ["進行方向", "Direction of travel"],
  boxLegend: ["検出矩形（破線は向きの推定対象外）", "Detected box (dashed when heading is unavailable)"],
  arrowLegend: ["矢印の破線は検出時、実線は補正後", "Dashed arrows show detected directions. Solid arrows show corrected directions."],
  trackingLegend: ["車体の検出状況", "Car detection status"],
  positionTracked: ["位置あり", "Position tracked"],
  bodyOnly: ["車体のみ", "Body only"],
  notTracked: ["未検出", "Not detected"],
  detectedAngle: ["オリジナル（検出値）", "Original (detected)"],
  existingAngle: ["既存の補正", "Existing correction"],
  referenceAngle: ["3D軌跡と車体軸から算出", "From the 3D path and car axis"],
  estimatedByReference: ["破線は位置・車体軸の補完", "Dashed lines show estimated position or car orientation"],
  referenceReading: ["3D補正 {0}　差（検出 {1}・既存 {2}）", "3D {0} · Δ detected {1} / previous {2}"],
  referenceVsRaw: ["検出値との差　平均 {0}°・最大 {1}°", "Difference from detected · Average {0}° · Maximum {1}°"],
  referenceVsExisting: ["既存補正との差　平均 {0}°・最大 {1}°", "Difference from existing · Average {0}° · Maximum {1}°"],
  legacyAngle: ["灰色は従来の補正 · ", "Gray shows previous correction · "],
  estimatedAngle: ["破線は補完", "Dashed lines show estimated values"],
  screenAngle: ["画面上の向き（−180°〜+180°）", "On-screen direction (−180° to +180°)"],
  detectedDirection: ["灰色の破線は検出値", "Gray dashed lines show detected directions"],
  correctedDirection: ["· 色付きの実線は補正後", "· Solid colored lines show corrected directions"],
  travelChart: ["進行方向の時系列グラフ", "Direction of travel over time"],
  bodyHeading: ["車体前方", "Car heading"],
  headingChart: ["車体前方の時系列グラフ", "Car heading over time"],
  showBoxes: ["検出矩形も表示", "Also show detected boxes"],
  videoAlt: ["完成した動画", "Finished video"],
  videoReady: ["完成動画", "Finished video"],
  save: ["動画を保存", "Save video"],
  replayTitle: ["3Dリプレイ", "3D replay"],
  replayViews: ["カメラ視点", "Camera views"],
  replayChase: ["後方追従", "Chase camera"],
  replayOnboard: ["車載", "Onboard camera"],
  replayOrbit: ["自由視点", "Free view"],
  replayOrbitHelp: ["ドラッグやスワイプで視点を回せます。矢印キーでも操作できます。", "Drag, swipe, or use the arrow keys to orbit the car."],
  replayLookHelp: ["ドラッグやスワイプ、矢印キーで見回せます。離すと元の向きへ戻ります。", "Drag, swipe, or hold the arrow keys to look around. Let go to return to the original view."],
  replayWatch: ["観戦", "Watch"],
  replaySpots: ["観戦する場所", "Where to watch from"],
  replayBroadcast: ["中継", "Broadcast"],
  replaySofa: ["ソファ", "Sofa"],
  replayWalk: ["歩く", "On foot"],
  replayTrackCar: ["車を目で追う", "Keep the car in view"],
  replayWalkHelp: ["1/28の人になって歩けます。左下の丸を動かすと歩き、ほかの場所をなぞると見回せます。矢印キーやWASDでも歩けます。車に歩いて触れると乗り込めます。", "Walk around at 1/28 scale. Move the circle at the lower left to walk and drag elsewhere to look around. The arrow keys or WASD also work. Walk into the car to get in."],
  replaySeats: ["車載カメラの位置", "Onboard camera position"],
  replayDriverSeat: ["運転席", "Driver"],
  replayRoadSeat: ["車なし", "No car"],
  replayRearSeat: ["後ろ", "Rear"],
  replayTandemSeat: ["追走", "Chase car"],
  replayGetOut: ["降りる", "Get out"],
  replayWheelSeat: ["後輪の横", "Rear wheel"],
  replayRotationComparison: ["前方の補正を比較", "Compare heading corrections"],
  replayBeforeRotation: ["画像補正前", "Before image correction"],
  replayAfterRotation: ["画像補正後", "After image correction"],
  replayAfterReference: ["基準補正後", "After reference correction"],
  replayCanvas: ["ラジコンの走行を再現した3Dリプレイ", "3D replay of your RC car run"],
  replayPlay: ["再生", "Play"],
  replayPause: ["一時停止", "Pause"],
  replayFull: ["全画面", "Full screen"],
  replayMake: ["この視点で動画を作る", "Make a video of this view"],
  replayMaking: ["3D動画を作成中 {0}%", "Making the 3D video {0}%"],
  replayMade: ["3D動画ができました。", "The 3D video is ready."],
  replayMadeSilent: ["3D動画ができました（音声なし）。", "The 3D video is ready (without sound)."],
  replayMakeFailed: ["この端末では3D動画を作れませんでした。", "The 3D video could not be made on this device."],
  replaySave: ["3D動画を保存", "Save the 3D video"],
  replayFullExit: ["閉じる", "Close"],
  replaySeek: ["完成動画とリプレイの再生位置", "Video and replay position"],
  replayCarSize: ["車体サイズ", "Car size"],
  replayAutoCarSize: ["自動 {0}%", "Auto {0}%"],
  replayCarType: ["車のタイプ", "Car type"],
  replaySedan: ["スポーツセダン", "Sport sedan"],
  replayCorvette: ["コルベット風", "Corvette style"],
  replaySupra: ["スープラ風", "Supra style"],
  replaySilvia: ["シルビア風", "Silvia style"],
  replayYaris: ["ヤリス風", "Yaris style"],
  replayBackdrop: ["背景", "Background"],
  replayGarageLoft: ["コンクリートのガレージ（暖色）", "Concrete garage (warm)"],
  replayGarageMono: ["コンクリートのガレージ（黒）", "Concrete garage (black)"],
  replayGarageDay: ["コンクリートのガレージ（朝）", "Concrete garage (morning)"],
  replayGarageWood: ["木造のガレージ", "Timber garage"],
  replayBackdropVideo: ["動画の色", "Colors from the video"],
  replayRealColor: ["実車の色を使う", "Use the real car's colors"],
  replayCarLights: ["ライト", "Lights"],
  replayChaseCar: ["追走の車", "Chase car"],
  replayReadingColor: ["動画から色を読み取っています…", "Reading colors from the video…"],
  replayNoColor: ["車がはっきり写った場面がなく、色を読み取れませんでした。", "No clear view of the car was found, so its colors could not be read."],
  replayPlayFailed: ["再生できませんでした。もう一度お試しください。", "Playback could not start. Please try again."],
  replayMissingPosition: ["車体の位置がわかるまで、直前の姿勢を表示しています。", "Holding the last known pose while tracking is unavailable."],
  replayUnavailable: ["軌跡または車体の向きを十分に検出できず、3Dリプレイを作成できません。", "There is not enough position or heading data to create a 3D replay."],
  readjust: ["設定を調整して作り直す", "Adjust settings and remake"],
  releases: ["更新履歴", "What's new"],
  olderReleases: ["過去の更新履歴", "Earlier releases"],
  r010: ["試作リリース。日本語・英語の切り替えに対応し、白煙の量の上限を従来の1.5倍にしました。", "Prototype release. Added Japanese and English language switching and raised the maximum white smoke amount by 50%."],
  r27: ["部屋が消えていく間に視点が真上へ移り、車体の残像で走ったコースを描く終了演出を追加しました。", "Added an outro that moves to an overhead view and reveals the course in car afterimages as the room fades away."],
  r26: ["タップやドラッグでの車体指定、ドリフト角の事前補正、完成動画の走行分析を追加しました。描画中は動画の下で演出を切り替えられ、完成後は設定を調整して作り直せます。", "Added tap and drag car selection, drift-angle correction, and driving analysis. You can switch effects while rendering and adjust settings after export."],
  r25: ["円やタイルの目地から傾きを自動推定し、ドリフト角の短い誤検知を補正するようにしました。出力画面から「再調整する」で車体指定に戻れます。", "Added automatic tilt estimation from circles or tile seams, brief drift-angle correction, and a shortcut back to car selection."],
  r24: ["煙モードに、直線でも速度に応じて巻き上がり、通過後に霞が残るラリーの砂ぼこりを追加しました。", "Added rally dust that rises with speed on straights and lingers after the car passes."],
  r23: ["自動カメラと開始・終了演出を改善し、1台の車体追跡に傾き補正を追加しました。書き出し後も走行の分析を確認でき、完成動画を再生してから保存できます。", "Improved the automatic camera, intro, and outro. Added tilt correction for single-car tracking, post-export analysis, and preview before saving."],
  r22: ["動画の差し替えや書き出しの再試行を安定させ、車体検出後は元の再生位置へ戻るようにしました。", "Improved video replacement and export retries, and restored the current frame after car detection."],
  r21: ["タップ時の車体検出と近接する2台の分離を改善し、ズームの維持と煙の減衰を調整しました。", "Improved tap detection and nearby-car separation, and tuned zoom holds and smoke fade-out."],
  r20: ["2台の車体追跡と煙の出やすさ調整に対応し、自動拡大を安定させました。", "Added two-car tracking and smoke sensitivity, and stabilized auto zoom."],
  r19: ["煙モードを追加し、煙の量と自動拡大を調整できるようにしました。", "Added Smoke mode with adjustable smoke amount and auto zoom."],
  r18: ["フレーム単位の書き出しと等速プレビューを標準にし、過去の更新履歴を折りたたみました。", "Made frame-by-frame export and real-time preview the defaults, and collapsed older release notes."],
  r17: ["フレーム単位の書き出しと等速プレビューを追加しました。", "Added frame-by-frame export and real-time preview."],
  r16: ["全演出に自動拡大を追加し、終了演出・車体抽出・処理速度を改善しました。", "Added auto zoom to every effect and improved the outro, car cutouts, and performance."],
  r15: ["書き出し時の描画と車体抽出を軽量化しました。", "Sped up export rendering and car cutouts."],
  r14: ["ズームの上限を2倍にしました。", "Limited zoom to 2×."],
  r13: ["ズーム描画と車体解析を軽量化しました。", "Sped up zoom rendering and car analysis."],
  r12: ["ボタンを「走りを描く」に変更しました。", "Renamed the main button to “Create video.”"],
  r11: ["残像に連動するズームを追加しました。", "Added zoom that responds to afterimages."],
  r10: ["履歴を追加し、残像を濃くしました。", "Added release notes and darkened afterimages."],
  r9: ["自動演出を追加しました。", "Added automatic effects."],
  r8: ["タップでの車体検出を改善しました。", "Improved tap-to-select car detection."],
  r7: ["最大8台の追走に対応しました。", "Added support for up to eight chase cars."],
  r6: ["ストロボ演出を追加しました。", "Added the Strobe effect."],
  r5: ["画面を水墨画風にしました。", "Introduced the ink-wash visual style."],
  r4: ["開始画面のロゴを見やすくしました。", "Improved logo legibility on the start screen."],
  r3: ["動画保存時にメッセージを表示しました。", "Added feedback when saving a video."],
  r2: ["音声付きMP4の保存に対応しました。", "Added MP4 export with audio."],
  r1: ["残像・追走モードを公開しました。", "Released Trail and Chase modes."],
  loadingVideo: ["動画を読み込み中…", "Loading video…"],
  checkingHistory: ["前回の編集を確認中…", "Checking for a previous edit…"],
  unreadableVideo: ["動画を読み込めませんでした。動画ファイルを選び直してください。", "Could not load this video. Choose a different video file."],
  tapCar: ["車体の中央をタップしてください。", "Tap the center of the car."],
  carSelected: ["車体を選択しました。", "Car selected."],
  reselectCar: ["このコマの車体をタップすると、選び直せます。", "Tap the car in this frame to select it again."],
  autoDegrees: ["{0}°（自動）", "{0}° (auto)"],
  degreeText: ["{0}度", "{0} degrees"],
  autoTiltText: ["{0}、自動推定", "{0}, estimated automatically"],
  loadingSettings: ["前回の設定を読み込み中…", "Loading previous settings…"],
  settingsRestored: ["前回の設定を反映しました。", "Previous settings applied."],
  restoreFailed: ["前回の設定を復元できませんでした。車体をタップしてください。", "Could not restore the previous settings. Tap the car to select it."],
  findingCar: ["前後のフレームから車体の輪郭を探しています…", "Finding the car's outline in nearby frames…"],
  widenSearch: ["探索範囲を広げて車体の輪郭を探しています…", "Looking for the car in more frames…"],
  carNotFound: ["車体を見つけられませんでした。車体全体をドラッグで囲んでください。", "Could not find the car. Drag a box around the entire car."],
  autoSelectFailed: ["車体を自動で選べませんでした。車体全体をドラッグで囲んでください。", "Automatic selection failed. Drag a box around the entire car."],
  boxCar: ["車体全体をドラッグで囲んでください。", "Drag a box around the entire car."],
  seeking: ["動画の位置を移動中です。表示でき次第、車体を選択します。", "Seeking to this frame. Car selection will continue once it loads."],
  seekFailed: ["この位置の映像を読み取れませんでした。別の位置で車体を選んでください。", "Could not read this frame. Try selecting the car in a different frame."],
  frameUnreadable: ["このフレームを読み取れませんでした。囲み直してください。", "Could not read this frame. Drag a box around the car again."],
  minimum: ["最少", "Minimum"],
  less: ["少なめ", "Low"],
  more: ["多め", "High"],
  maximum: ["最大", "Maximum"],
  muchMore: ["かなり多い", "Very high"],
  hardest: ["かなり出にくい", "Very low"],
  harder: ["出にくい", "Low"],
  easier: ["出やすい", "High"],
  easiest: ["かなり出やすい", "Very high"],
  previewFailed: ["プレビューを再生できませんでした。完成した動画は保存できます。", "The preview could not play. You can still save the finished video."],
  adjustHelp: ["設定を変えたら「この設定で作り直す」を押してください。", "When you're ready, select “Render with these settings.”"],
  chooseSavePlace: ["開いたメニューで動画の保存先を選んでください。", "Choose where to save the video in the menu."],
  checkSaved: ["選択した保存先で動画を確認してください。", "Check the location you selected for the video."],
  downloadStarted: ["動画のダウンロードを開始しました。", "Video download started."],
  trackingCar: ["車体を追跡中", "Tracking the car"],
  mixingAudio: ["音声を合成中…", "Adding audio…"],
  withAudio: ["音声付きの動画を保存できます。", "Your video is ready to save with audio."],
  noSourceAudio: ["元動画に音声トラックがありません。動画を保存できます。", "Your video is ready to save. The original had no audio track."],
  audioFailed: ["元動画の音声を合成できませんでした。無音の動画を保存できます。", "Could not add the original audio. You can save the video without sound."],
  creatingVideo: ["動画を作成中…", "Creating video…"],
  drawingEffects: ["演出を描画中", "Rendering effects"],
  finishingVideo: ["動画を仕上げ中…", "Finishing video…"],
  unsupportedExport: ["このブラウザではMP4を書き出せません。", "This browser cannot export MP4."],
  preparingBackground: ["背景を準備中", "Preparing background"],
  checkingEarlierFrames: ["選んだコマより前の車体を確認中", "Tracking the car before the selected frame"],
  preparingVideo: ["動画を準備中…", "Preparing video…"],
  exportFailed: ["書き出しに失敗しました。もう一度お試しください。", "Export failed. Please try again."],
  angleScale: ["ドリフト角（−{0}°〜+{0}°）", "Drift angle (−{0}° to +{0}°)"],
  difference: ["（差 {0}°）", " (difference: {0}°)"],
  comparisonReading: ["{0}　検出 {1}　{2} {3}{4}", "{0} · Detected {1} · {2} {3}{4}"],
  corrected: ["補正", "Corrected"],
  estimated: ["補完", "Estimated"],
  angleReading: ["{0}　角度 {1}", "{0} · Angle {1}"],
  correctedFrames: ["補正 {0}コマ（差 {1}°以上）", "{0} corrected frames (≥{1}° difference)"],
  estimatedFrames: ["補完 {0}コマ", "{0} estimated frames"],
};

let uiLanguage = 'ja';
const liveUiText = new WeakMap();
const uiMessages = new WeakMap();

function uiText(key, ...values) {
  if (!key) return '';
  return uiStrings[key][uiLanguage === 'en' ? 1 : 0].replace(/\{(\d+)\}/g, (_, index) => values[index]);
}

function bindUiText(element, render) {
  liveUiText.set(element, render);
  element.setAttribute?.('data-i18n-live', '');
  render();
}

function setUiText(element, key, ...values) {
  uiMessages.set(element, [key, ...values]);
  bindUiText(element, () => {
    const text = uiText(key, ...values);
    if (element.textContent !== text) element.textContent = text;
  });
}

function copyUiText(target, source) {
  setUiText(target, ...(uiMessages.get(source) ?? ['']));
}

function setUiLanguage(language) {
  uiLanguage = language === 'en' ? 'en' : 'ja';
  const attributes = ['alt', 'aria-label', 'aria-valuetext', 'content'];
  if (document.documentElement) document.documentElement.lang = uiLanguage;
  for (const element of document.querySelectorAll?.('[data-i18n]') ?? []) {
    element.textContent = uiText(element.getAttribute('data-i18n'));
  }
  for (const name of attributes) {
    for (const element of document.querySelectorAll?.(`[data-i18n-${name}]`) ?? []) {
      element.setAttribute(name, uiText(element.getAttribute(`data-i18n-${name}`)));
    }
  }
  for (const element of document.querySelectorAll?.('[data-i18n-live]') ?? []) {
    liveUiText.get(element)?.();
  }
}

function connectLanguageControl(select) {
  const key = 'drift-echo-language';
  let saved;
  try { saved = window.localStorage?.getItem(key); } catch { /* Use Japanese when storage is unavailable. */ }
  select.value = saved === 'en' ? 'en' : 'ja';
  setUiLanguage(select.value);
  select.onchange = () => {
    setUiLanguage(select.value);
    try { window.localStorage?.setItem(key, uiLanguage); } catch { /* Keep the choice for this page. */ }
  };
}
