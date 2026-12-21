/**
 * 画面の文言: 日本語 (#50 i18n)。**これが正の辞書**で、他の言語はこれと同じ形を持つ (`messages.ts`)。
 *
 * - キーは意味の名前 (計画 Q4)。画面ごとに入れ子にする
 * - 値は文字列か、引数を取って文字列を返す関数 (数や名前を差し込む文)
 * - 概念の語 (File・Sheet・branch・commit・node など) は英語のまま書く (visual language §7)
 */
export const ja = {
  language: {
    label: '言語',
    names: { ja: '日本語', en: 'English' },
  },
  header: {
    toolbar: 'グラフの操作',
    copyLink: 'この view のリンクを写す',
    linkCopied: 'リンクを写しました',
    pastTooltip: '過去の時点の姿です。編集できません',
    pastCompact: '時点',
    pastFull: '過去の時点 · 読み取り専用',
    pendingTooltip: 'まだ commit していない変更',
    pending: (count: number) => `${count} 変更`,
    search: 'この Sheet を検索',
    property: 'property',
    map: 'map',
    /** 書いた人の avatar の on/off (#354) */
    authors: '書いた人',
    undo: '元に戻す',
    redo: 'やり直す',
    group: 'group にまとめる',
    ungroup: 'group を解く',
    tidy: '整える',
    exportPng: 'PNG で書き出す',
    more: 'その他の操作',
    commit: 'commit',
    merge: 'merge',
    arrange: '並べる (開発用)',
    arrangeMenu: '並べるグラフ',
    noArrangeable: '並べられるタブがありません',
  },
  tabs: {
    bar: '開いているグラフ',
    close: (label: string) => `${label} を閉じる`,
    unconfirmedConflict: '確かめていない競合があります',
    /** 溢れたときに出す、開いているタブの一覧 (#371) */
    list: '開いているタブの一覧',
    pastSuffix: '時点',
  },
  authors: {
    /** 書いた人の avatar の並び (読み上げ) */
    region: (names: string) => `書いた人: ${names}`,
    agentVerified: (name: string) => `${name} (agent・裏付けあり)`,
    agentClaimed: (name: string) => `${name} (agent・名乗りのみ)`,
    more: (n: number) => `ほか ${n} 人`,
  },
  notices: {
    /** module の知らせ (届いた依頼など) を開く */
    open: '開く',
    dismiss: (from: string) => `${from} からの知らせを閉じる`,
    /** File ごとの上限を超えて畳んだ知らせ (#393) */
    more: (count: number) => `ほか ${count} 件`,
    /** template の版の通知 (template-update D3) */
    templateRegion: 'template の版',
    templateNewer: (sheet: string, template: string) =>
      `「${sheet}」に当てた「${template}」に新しい版があります`,
    templateDeleted: (sheet: string, template: string) =>
      `「${sheet}」に当てた「${template}」は削除されました。この Sheet は当てた版のまま使えます`,
    templatePull: '最新の版にする',
    templateDismiss: (sheet: string, template: string) =>
      `「${sheet}」の「${template}」の知らせを閉じる`,
    /** 名前を読めない template */
    unnamedTemplate: 'template',
  },
  rightSidebar: {
    region: '詳細',
    heading: '詳細',
    paneSwitch: '詳細の種類',
    propertyRegion: '詳細の property',
    noSelection: '要素を選ぶと、その property が出ます',
    panes: { property: 'property', timeline: 'timeline' },
  },
  pane: {
    bringToFront: '前に出す',
    close: (label: string) => `${label} の pane を閉じる`,
    loading: '読み込み中…',
    missing: 'このグラフは見つかりません',
  },
  sidePanel: {
    expand: (name: string) => `${name}を広げる`,
    collapse: (name: string) => `${name}を畳む`,
    width: (name: string) => `${name}の幅`,
  },
  timeline: {
    noGraph: 'グラフを開くと、その履歴が出ます',
    focused: (title: string) => `「${title}」に関わる変更だけを出しています`,
    loading: '読み込み中…',
    tree: 'version tree',
    lane: (name: string) => `${name} の線`,
    changes: (count: number) => `${count} 件の変更`,
    noComment: '(コメントなし)',
    branchPoint: (name: string) => `branch ${name}`,
    mergePoint: (name: string) => `merge ${name}`.trim(),
    merged: ' (merged)',
    operationInspector: 'operation inspector',
    changeInspector: 'change inspector',
    operationKinds: {
      branch: 'branch の作成',
      commit: 'commit',
      merge: 'merge',
    },
    fields: { kind: '種類', comment: 'コメント', actor: 'actor', time: '時刻' },
    ops: 'op',
    related: '関係する node/edge',
    unnamedElement: '(名前の無い要素)',
    missingElement: '(その時点には無い要素)',
    openWithHighlight: 'この要素を強調して、その時点のグラフを開く',
    openPast: 'その時点のグラフを開く',
    returnToOrigin: '元のグラフに戻る',
    opKinds: {
      'node.add': 'node を追加',
      'node.remove': 'node を削除',
      'node.setParent': 'node の親を変更',
      'node.setContent': 'node の本文を変更',
      'node.setLabel': 'node の種類を変更',
      'node.setProperty': 'node の property を変更',
      'node.setProperties': 'node の property を変更',
      'node.setLayout': 'node の位置・大きさを変更',
      'node.setStyle': 'node の見た目を変更',
      'edge.add': 'edge を追加',
      'edge.remove': 'edge を削除',
      'edge.reconnect': 'edge を繋ぎ替え',
      'edge.setLabel': 'edge の名前を変更',
      'edge.setProperty': 'edge の property を変更',
      'edge.setProperties': 'edge の property を変更',
      'edge.setLayout': 'edge の形を変更',
      'edge.setStyle': 'edge の見た目を変更',
      'edge.setLabelOffset': 'edge の名前の位置を変更',
    },
  },
  sidebar: {
    dragSheetRef:
      'canvas へドラッグすると、この Sheet を指す graph node を置く',
    localOnlyFile: 'この端末だけの File (アカウントに保存していない)',
    shareDetached:
      '共有が切れています。この File の参加者ではないので, ほかの参加者の編集は届きません (ここまでの内容は手元に残っています)。押すと参加者一覧',
    participantsShared: (count: number) => `参加者一覧 (共有中: ${count} 人)`,
    participants: '参加者一覧',
    moveToFolder: 'Folder へ移す',
    moveFileToFolder: (name: string) => `${name} を Folder へ移す`,
    details: '詳細',
    deleteFile: 'File を削除',
    moveDestination: (name: string) => `${name} の移し先`,
    topLevel: 'トップ・レベル',
    matchedSheets: (name: string) => `${name} の当たった Sheet`,
    deleteSheet: 'Sheet を削除',
    mergeToTrunk: 'trunk に merge',
    closeBranch: 'branch を閉じる',
    deleteBranch: 'branch を削除',
    addSheet: '+ Sheet を追加',
    addSheetWithTemplate: 'template 付きで Sheet を追加',
    addTemplate: (name: string) => `+ ${name} を追加`,
    collapseFolder: (name: string) => `${name} を畳む`,
    expandFolder: (name: string) => `${name} を開く`,
    createFolderInside: 'この中に Folder を作る',
    createFolderIn: (name: string) => `${name} の中に Folder を作る`,
    rename: '名前を変える',
    renameFolder: (name: string) => `${name} の名前を変える`,
    deleteFolder: '削除',
    cannotDeleteNonEmpty: '空でない Folder は削除できません',
    deleteFolderNamed: (name: string) => `${name} を削除`,
    newFileName: '新しい File の名前',
    createFile: 'File を作る',
    importTitle: 'インポート (.conversensus)',
    import: 'import',
    participateTitle: '参加コードで参加する',
    participate: '参加',
    createFolder: 'Folder を作る',
    nameSearchPlaceholder: '名前で探す (File・Sheet・Folder)',
    nameSearchLabel: 'File・Sheet・Folder を名前で探す',
    globalSearch: 'File をまたいで中身も探す (⌘⇧F)',
    treeOrderLabel: 'Folder・File・Sheet の並べ方',
    treeOrder: {
      created: { asc: '作った順', desc: '新しい順' },
      name: { asc: '名前順', desc: '名前の逆順' },
    },
    noNameMatch: (query: string) => `「${query}」に当たる名前はありません`,
    logout: 'ログアウト',
    login: 'ATProto ログイン',
    guide: '入門を読む',
    version: (label: string) => `版 ${label}`,
  },
  settings: {
    name: '名前',
    description: '概要',
    descriptionPlaceholder: '概要を入力…',
    saveToAccount: 'アカウントに保存する',
    applyTemplate: 'template を当てる',
    pullTemplate: (name: string) => `「${name}」を最新の版にする`,
    detachTemplate: (name: string) => `「${name}」を外す`,
    export: 'エクスポート (.conversensus)',
    ok: 'OK',
  },
  search: {
    region: '検索',
    term: '検索語',
    sheetPlaceholder: 'この Sheet を検索',
    close: '検索を閉じる',
    noMatch: (query: string) => `「${query}」に当たるものはありません`,
    global: 'File をまたいで探す',
    globalPlaceholder: '名前と中身を探す',
    caseSensitive: '大文字と小文字を区別する (中身)',
    nameHits: '名前の当たり',
    nameHitsHeading: (count: number) => `名前 (${count} 件)`,
    contentHits: '中身の当たり',
    contentHitsHeading: (count: number, truncated: boolean) =>
      `中身 (${count} 件${truncated ? '。多すぎるので途中まで' : ''})`,
    searching: '中身を探しています…',
    contentField: '本文',
  },
  sync: {
    localOnly: 'この端末にだけ保存されています (ログインすると同期されます)',
    saved: 'アカウントに保存済み',
    unsaved: (count: number, overflowed: boolean) =>
      `未保存の変更 ${count} 件${overflowed ? '以上' : ''}`,
    syncing: '同期中…',
    syncNow: '今すぐ同期',
    detached: '共有が切れている',
  },
  banners: {
    localOnlyEdits: '未ログインの編集',
    localOnlyEditsText: (count: number) =>
      `未ログイン: この端末にだけ ${count} 件の編集があります。ログインすると送られます`,
    storageAtRisk: '端末だけの File が消えるおそれ',
    storageAtRiskText: (count: number) =>
      `このブラウザは、しばらく使わない間にこの端末だけの File (${count} 件) を消すことがあります。`,
    storageAtRiskSignedIn:
      'File の詳細の「アカウントに保存する」で保存してください',
    storageAtRiskSignedOut: 'ログインしてアカウントに保存してください',
  },
  nodeActions: {
    /** node のそば・右クリックのメニューの名前 (読み上げ) */
    region: 'node の操作',
    /** dialog の「実行」 */
    run: '実行',
    /** 宛先などの候補が 1 人もいない */
    noActors: '選べる参加者がいない',
  },
  common: {
    cancel: 'キャンセル',
    close: '閉じる',
    ok: 'OK',
    notice: '通知',
    confirm: '確認',
    input: '入力',
  },
  login: {
    title: 'ATProto ログイン',
    oauthNote:
      'あなたの PDS のページへ移ってログインし、このアプリに戻ってきます。',
    failed:
      'ログインに失敗しました。ハンドルまたはパスワードを確認してください。',
    couldNotStart:
      'ログインを始められませんでした。ハンドルを確認してください。',
    handle: 'ハンドル',
    password: 'パスワード',
    submitting: 'ログイン中…',
    submit: 'ログイン',
  },
  commit: {
    title: 'commit を作成',
    noChanges: '変更なし',
    nodeAdd: (n: number) => `node 追加: ${n}`,
    nodeUpdate: (n: number) => `node 変更: ${n}`,
    nodeMovedOnly: (n: number) => ` (うち移動のみ: ${n})`,
    nodeRemove: (n: number) => `node 削除: ${n}`,
    edgeAdd: (n: number) => `edge 追加: ${n}`,
    edgeUpdate: (n: number) => `edge 変更: ${n}`,
    edgeMovedOnly: (n: number) => ` (うち経路のみ: ${n})`,
    edgeRemove: (n: number) => `edge 削除: ${n}`,
    messagePlaceholder: 'commit メッセージを入力…',
    shortcut: 'Cmd+Enter で commit',
    submit: 'commit',
  },
  invitation: {
    title: '参加者一覧',
    status: {
      sent: '依頼中',
      accepted: '参加中',
      revoked: '離脱中',
      resigned: '離脱中',
      invalid: '無効',
    },
    actions: {
      preview: '中身を見る',
      accept: '承認',
      resign: '参加取りやめ',
      reinvite: '再度参加依頼',
      reopen: 'この File を引き取る',
      cancelInvite: '依頼キャンセル',
      revoke: '参加取りやめ',
    },
    copyFailed: 'コピーできなかった。手で選んでコピーしてほしい:',
    unreadable: (count: number) =>
      `${count} 人分の記録が読めなかった。名簿が欠けている可能性がある。`,
    columns: {
      participant: '参加者',
      inviter: '依頼者',
      status: '状態',
      history: '参加履歴',
      actions: '操作',
    },
    historyOf: (name: string) => `${name} の参加履歴`,
    /** agent の宣言 (設計 agent-actor.md D2) */
    agent: {
      verified: 'agent (裏付けあり)',
      claimed: 'agent (名乗りのみ)',
      operator: (name: string) => `operator: ${name}`,
      model: (name: string) => `model: ${name}`,
      acknowledge: '自分の agent と認める',
      unacknowledge: '認めるのをやめる',
      acknowledged: '自分の agent と認めています',
      unacknowledgeTitle:
        'この agent の印が「名乗りのみ」に戻ります。参加は取りやめになりません',
      verifiedTitle: 'operator も、この agent を自分のものと認めています',
      claimedTitle:
        'agent がこの operator を名乗っていますが、operator はまだ認めていません',
      confirmAcknowledge: (handle: string, did: string) =>
        `${handle} (${did}) を自分の agent と認めますか? 認めると、参加者全員の画面でこの agent に「裏付けあり」と出ます。自分が動かしている agent か確かめてください。`,
    },
    copied: 'コピーした',
    copyCode: 'コードをコピー',
    handles: 'ハンドル名',
    handlesPlaceholder: 'ハンドル・ネーム, ハンドル・ネーム',
    invite: '参加依頼する',
    rejected: (parts: string) => `いまの操作は名簿に反映されなかった: ${parts}`,
    rejectedPart: (count: number, reason: string) => `${count} 件 (${reason})`,
    rejectReasons: {
      issuerNotParticipating: '発行者が参加者でない',
      issuerNotInvited: '発行者が招待されていない',
      targetNotInRoster: '対象が名簿にいない',
      targetAlreadyParticipating: '対象は既に参加者',
      duplicateGenesis: '起点が二重',
      rosterNotEmpty: 'まだ参加している人がいる',
      noGenesis: '起点がまだ見えていない',
      notFounder: '起点を書いたのが創設者ではない',
    },
  },
  acceptInvitation: {
    title: '参加依頼の承認',
    body: (inviter: string, invitee: string, fileName: string) =>
      `${inviter} さんが、あなた ${invitee} さんを File “${fileName}” の対話への参加を依頼しています。`,
    accept: '参加する',
  },
  participate: {
    title: '共同作業に参加',
    heading: '参加コードを入力',
    body: '受け取った参加コードを貼り付けてください。',
    code: '参加コード',
    submit: '参加する',
  },
  participationHistory: {
    title: (name: string) => `参加履歴 - ${name}`,
    empty: 'まだ記録がない。',
    columns: ['依頼', '依頼取り止め', '参加', '参加取り止め'],
  },
  templateApply: {
    title: 'Sheet を追加',
    body: '当てる template graph を選んでください',
    submit: 'Sheet を追加',
    applyTitle: 'template を当てる',
    applyBody:
      'この Sheet に当てる template graph を選んでください。今ある node の種類は変わりません',
    applySubmit: '当てる',
  },
  conflicts: {
    region: '競合の通知',
    close: '競合の通知を閉じる',
    detected: (count: number) => `merge で ${count} 件の競合を検出しました`,
    arrived: (count: number) => `相手が保留した競合が ${count} 件届きました`,
    recorded: (count: number) =>
      `${count} 件を保留として記録しました。後から対話で決められます。`,
    tierCount: (title: string, count: number) => `${title} ${count} 件`,
    arrivedHeading: (count: number) => `相手が保留した競合 ${count} 件`,
    arrivedNote:
      '相手の手元で検出され、保留として記録されています。後から対話で決められます。',
    unnamed: '(名前のない要素)',
    decideInMerger: 'merger で決める',
    tiers: {
      content: {
        title: '内容の競合',
        handling:
          'いまは後から来た方が残っています。どちらを採るかは対話で決めます。',
      },
      structure: {
        title: '構造の競合',
        handling: '片方の操作が、もう片方の前提を壊しています。',
      },
      layout: {
        title: '位置・大きさの競合',
        handling: '後から来た方になりました。対話は起こしません。',
      },
    },
    aspects: { position: '位置', size: '大きさ', route: '経路' },
    property: (name: string) => `property「${name}」を二人が別々の値にしました`,
    content: '内容を二人が別々に書き換えました',
    removeDependency: '片方が消したものを、もう片方が使っています',
    parallelStructure: 'つなぎ方を二人が別々に変えました',
    layout: (aspect: string) => `${aspect}を二人が別々に変えました`,
  },
  overwrites: {
    region: '上書きの報告',
    heading: (count: number) =>
      `あなたが書いた ${count} 件が, 相手の編集で変わりました`,
    dismissLabel: '上書きの報告を消す',
    dismiss: '消す',
    property: (name: string) => `property「${name}」が別の値になりました`,
    content: '内容が書き換えられました',
    structure: 'つなぎ方が変えられました',
    layout: (aspect: string) => `${aspect}が変えられました`,
  },
  merger: {
    target: 'merge 先',
    source: 'merge 元',
    oneSide: '一方',
    otherSide: 'もう一方',
    categories: { content: '内容', structure: 'つなぎ方', layout: '位置' },
    text: (content: string) => `本文「${content}」`,
    name: (label: string) => `名前「${label}」`,
    removeProperty: (name: string) => `property ${name} を消す`,
    setProperty: (name: string, value: string) => `property ${name} = ${value}`,
    removed: '削除',
    added: '追加',
    unnamed: '(名前のない要素)',
    aboutProperty: (name: string) => ` の property「${name}」`,
    comment: 'merge のコメント',
    commentPlaceholder: 'コメント (merge の理由)',
    /** conflict list の領域の名前 (用語なので ja でも訳さない) */
    list: 'conflict list',
    listHeading: (resolved: number, total: number) =>
      `conflict list (${resolved} / ${total})`,
    /** merger で merge を確かめるボタン */
    mergeButton: 'merge',
  },
  update: {
    label: '新しい版の知らせ',
    text: '新しい版があります。再読み込みすると切り替わります',
    later: 'あとで',
    reload: '再読み込み',
  },
  storage: {
    unavailableTitle: 'この窓では保存できません',
    unavailableBody:
      '編集を保存する場所 (ブラウザの保存領域) を開けませんでした。プライベートブラウズの窓では保存できないことがあります。通常の窓で開き直してください。',
    reason: (reason: string) => `理由: ${reason}`,
    starting: '起動中…',
    erasedTitle: 'この端末の conversensus のデータを消しました',
    erasedBody: 'このタブを閉じてください。',
  },
  boundary: {
    app: 'conversensus',
    graph: 'グラフ',
    leftSidebar: '左サイドバー',
    rightSidebar: '右サイドバー',
    failed: (place: string) => `${place}を表示できませんでした`,
    retry: 'もう一度表示する',
    reload: '再読み込み',
  },
  graph: {
    readOnlyCatchingUp:
      '参加していなかった間の編集を取り込んでいます。終わるまで読み取り専用です',
    emptyHint: 'ダブルクリックで node を作る',
    emptyHintImage: '画像をドロップしても置けます',
    duplicateKinds: (labels: string) =>
      `同じ名前の種類があります: ${labels}。名前の重なった種類は、どれも使えません (当てた Sheet のメニューに出ません)`,
    unnamedEdge: '辺',
    emptyNode: '(空)',
    editHint: 'ダブルクリックで編集',
    groupDefault: 'グループ',
    diff: { add: '追加', update: '変更' },
    edgeKind: 'edge の種類',
    /** 種類の規則を外れた edge の理由 (template-update D5)。hover で出す */
    edgeViolation: {
      unknownKind: 'この edge の種類は、今の template にありません',
      ends: 'この edge の種類は、今の template ではこの両端の組に使えません',
    },
    edgesToChange: (count: number) => `${count} 本の edge を変更`,
    pathTypes: {
      default: 'Bezier（曲線）',
      straight: 'Straight（直線）',
      step: 'Step（直角）',
      smoothstep: 'Smooth Step（角丸）',
    },
    reverseEdge: '向きを入れ替える',
    reverseEdgeForbidden:
      'この edge の種類は、逆向きの組には使えないので入れ替えられません',
    autoHandles: '接続点を自動にする',
    autoHandlesTitle:
      '繋ぎ替えて決めた接続点をやめ、node の位置に合わせて選び直すようにします',
    unnamedKind: '(名前なし)',
    connectWithoutKind: 'ラベルなしで繋ぐ',
    nodeAppearance: 'node の見た目',
    appearances: { markdown: 'Markdown', group: 'group', image: '画像' },
    graphNodeTitle: 'この File に Sheet を足し、その graph node を置く',
    graphNode: 'グラフ',
    /** graph node の名前を変える口 (#402)。ダブルクリックは Sheet を開くので、別に出す */
    renameGraphNode: '名前を変える',
    fitNode: 'fit',
    fitNodeTitle: '中身に合わせた大きさにする (undo できる)',
    focusGroup: 'focus',
    focusGroupTitle: 'この group が画面いっぱいに入るよう拡大する',
    connections: 'つながり',
    connectionsTitle: 'この node と edge でつながる node を一覧する',
    connectionsRegion: 'node のつながり',
    connectionsDepth: '段数',
    connectionsNone: 'edge でつながる node はありません',
    connectionsClose: 'つながりを閉じる',
    connectionsEmptyContent: '(本文なし)',
    connectionsImage: '(画像)',
    graphNodeHint:
      'ダブルクリックで開く。名前は、選んで「名前を変える」か Enter / F2 で変えられる',
    vanishedSheetRef:
      '指していたシートは消えています。要らなければこの node を消してください',
  },
  image: {
    blocked:
      'この URL の画像は表示できません。画像をドロップすると保存されます',
    placeholder: '画像',
    urlPlaceholder: '画像URLを入力',
    failed: '画像を読み込めません',
    loading: '画像を読み込み中...',
    linkPrefix: '画像: ',
  },
  property: {
    close: 'property を閉じる',
    none: 'property はありません',
    showReadOnly: '読み取り専用も表示',
    newName: '追加する property の名前',
    newNamePlaceholder: '名前',
    newValue: '追加する property の値',
    newValuePlaceholder: '値',
    add: '追加',
    valueOf: (name: string) => `${name} の値`,
    remove: (name: string) => `${name} を削除`,
    kindOf: (template: string) => `${template} の種類`,
    typeOf: (name: string) => `${name} の型`,
    typePlaceholder: "型 (例: number・'高' | '低'・date?)",
    typeError: (reason: string) => `型を読めません: ${reason}`,
    editable: '適用先で編集できる',
    editableTitle:
      '外すと、適用先ではこの property の値は常に template の値 (既定値) になり、変えられません',
    defaultValueOf: (name: string) => `${name} の既定値`,
    noDefault: '既定値なし',
    missingValue: '値がありません (template が必須にしています)',
    typeMismatch: (type: string) => `template の型 ${type} に合いません`,
    readOnly: {
      templateFixed: 'template が値を決めていて、変更できません',
      templateKind: '種別は作成時に決まり、変更できません',
      system: 'アプリが付けた値で、変更できません',
      structuredValue: '構造を持つ値はこの画面では編集できません',
    },
    types: {
      string: '文字列',
      number: '数値',
      boolean: '真偽値',
      date: '日付',
      datetime: '日時',
      array: '配列',
      object: '構造体',
    },
  },
  app: {
    agentAcknowledgeFailed:
      'agent を認められなかった。ログインと接続を確かめて、もう一度試してほしい',
    emptyFilesTitle: 'File がありません',
    emptyFilesNote:
      'File は Sheet (グラフ) を束ねる単位です。新しく作るか、.conversensus を import するか、受け取った参加コードで共同作業に加わってください。',
    createFile: 'File を作る',
    participate: '参加コードで参加する',
    openFileTitle: 'File を開いてください',
    openFileNote: '左のサイドバーで File を選ぶと、その Sheet が開きます。',
    unnamedElement: '(名前のない要素)',
    folderExists: (name: string) =>
      `同じ階層に「${name}」という Folder があります`,
    folderName: 'Folder の名前:',
    folderNewName: (name: string) => `「${name}」の新しい名前:`,
    confirmDeleteSheet: (name: string) =>
      `Sheet「${name}」を削除しますか？\n中身もすべて削除されます。`,
    delete: '削除',
    linkFileMissing:
      'リンクの File はこの端末にありません。参加している File なら、同期が終わってからもう一度開いてください',
    copyLinkFailed: 'リンクを写せませんでした',
    pastSuffix: '時点',
    mergeSource: (label: string) => `merge 元: ${label} (開いた時点)`,
    mergeTarget: (label: string) => `merge 先: ${label}`,
    mergeResult: 'merge 後',
    take: '取り込む',
    takeIntoResult: (count: number) => `merge 後に取り込む (${count})`,
  },
  readOnlyView: {
    badge: '読むだけ',
    note: '参加していない File を読むだけで開いています。開いた時点の内容で、更新はされません。再読み込みで最新になります',
    loading: 'File を読んでいます…',
    notFound:
      'この File は見つかりませんでした。リンクが違うか、この PDS にない File です',
    deleted: 'この File は削除されています',
    failed: 'File を読めませんでした。時間をおいて再読み込みしてください',
    unreadable: (count: number) =>
      `${count} 人の参加者の記録を読めませんでした。読めた分を表示しています`,
    sheets: 'Sheet',
    close: '閉じる',
  },
  logout: {
    erase: '消してログアウト',
    keep: '残してログアウト',
    otherTabs:
      '別の conversensus のタブが開いているので、この端末のデータを消せません。\n他のタブ (インストールしたアプリの窓も含む) を閉じてから、もう一度ログアウトしてください。',
    question:
      'ログアウトします。この端末に保存した conversensus のデータ (File・設定) も消しますか?\n共有の端末では消してください。送ってある編集は PDS に残り、次にログインすれば戻ります。',
    unsent: (count: number, overflowed: boolean) =>
      `\n\nまだ送っていない編集が ${count} 件${overflowed ? '以上' : ''}あります。消すと失われます。`,
  },
  branchOps: {
    conflictCount: (category: string, count: number) =>
      `${category} ${count} 件`,
    openFailed: 'branch を開けませんでした。',
    namePrompt: 'branch 名を入力してください:',
    createFailed: 'branch の作成に失敗しました。',
    mergeFailed: 'merge に失敗しました。',
    confirmMergeConflicts: (name: string, conflicts: string) =>
      `branch "${name}" の取り込みで ${conflicts} を検出しました。取り込むと trunk に載り、取り消せません。続けますか?`,
    mergeReason: (name: string) =>
      `branch "${name}" を trunk に merge します。理由を入力してください:`,
    confirmClose: (name: string) => `branch "${name}" を close しますか？`,
    closeFailed: 'close に失敗しました。',
    confirmDelete: (name: string) =>
      `branch "${name}" を削除しますか？\nこの操作は取り消せません。`,
    deleteFailed: '削除に失敗しました。',
    commitFailed: 'commit に失敗しました。',
  },
  fileOps: {
    openFailed: 'File を開けませんでした。',
    confirmDelete: (name: string) =>
      `File「${name}」を削除しますか？\nSheet もすべて削除され、取り消せません。`,
    lastSheet: '最後の Sheet は削除できません',
    importFailed: 'インポートに失敗しました。ファイル形式を確認してください。',
    missingBlobs: (count: number) =>
      `${count} 個の画像の実体がこの端末に無いため, 書き出したファイルには含まれていません。`,
    adoptConfirm: 'アカウントに保存する',
    adoptCancel: 'この端末に残す',
    adoptFiles: (names: string) => `\n(File: ${names})`,
    adoptNamesSeparator: '、',
    adoptLastEdit: (at: string) => `\n(最後の編集: ${at})`,
    adoptWhose: (account: string | undefined) =>
      account ? `@${account} の` : 'あなたの',
    adoptEdits: (count: number) => (count > 0 ? `(編集 ${count} 件) ` : ''),
    adoptMessage: (edits: string, files: string, last: string, whose: string) =>
      `ログインしていない間にこの端末で作った・編集した File があります ${edits}${files}${last}\n` +
      `${whose}アカウントに保存して、他の端末や共有相手に届くようにしますか?\n` +
      '残す場合は、File ごと (名前も) この端末にだけ残ります。あとで File の詳細の「アカウントに保存する」から保存できます。',
  },
  participation: {
    noInviter: '招待者が分からない',
    previewNotReady: '中身の表示は step2 Phase 2 で繋ぐ',
    wrongAccount: 'この参加コードは別のアカウント宛である',
    invitationMissing: '参加依頼が見つからない。取り消された可能性がある',
    decode: {
      malformed: '参加コードとして読めない。貼り付け直してほしい',
      unsupportedVersion:
        'この参加コードは古い形式である。発行し直してもらってほしい',
      invalidFields:
        '参加コードの中身が揃っていない。発行し直してもらってほしい',
    },
    notFound: (handle: string) => `${handle} は見つからない`,
    self: (handle: string) => `${handle} は自分自身である`,
    alreadyParticipating: (handle: string) => `${handle} は既に参加している`,
    unreachable: (handle: string) =>
      `${handle} の PDS が分からない (DID 文書を引けない)`,
  },
  imageErrors: {
    notImage: (mime: string) => `画像ではないので追加できません (${mime})`,
    unknownType: '種別不明',
    tooLarge: (size: string, max: string) =>
      `画像が大きすぎます (${size})。上限は ${max} です`,
    bytes: (count: string) => `${count} バイト`,
  },
  importErrors: {
    readFailed: 'ファイルの読み込みに失敗しました',
    invalidFormat: (details: string) => `ファイル形式が不正です:\n${details}`,
  },
  storageReasons: {
    noOpfs:
      'OPFS が使えない (プライベートブラウズなど、保存領域の無い窓の可能性)',
    noIsolation:
      'cross-origin isolation が無い (COOP/COEP ヘッダが配信されていない)',
    workerFailed: (message: string) => `Worker を起動できない: ${message}`,
  },
};
