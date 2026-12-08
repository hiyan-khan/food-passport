const locales = {
  "zh-CN": {
    mergeConflict: "游客档案与账户中的记录有冲突。两边的原记录均已保留，此次未合并。可分别导出备份，或先使用账户。",
    signIn: "登录", account: "账户", unavailable: "邮箱登录试点尚未开通。游客档案、打卡和收藏可继续在本机使用。",
    email: "邮箱", send: "请求验证码", code: "六位验证码", verify: "验证", resend: "重新请求验证码",
    policyHelp: "提交邮箱前请阅读账户数据用途。", policy: "查看隐私政策与使用条款",
    requested: "请求已收到。获准的试点邮箱会收到验证码。", nickname: "昵称", saveName: "保存昵称",
    merge: "合并本机游客档案", separate: "暂缓合并，使用账户", mergeHelp: "可把本机护照、打卡、备注和收藏合并到此账户。本机游客原档和照片会保留。",
    sync: "立即同步", pending: "有本机更改待同步。", synced: "已同步", logout: "退出到游客模式",
    export: "下载账户档案备份", deleteStart: "删除账户", deleteConfirm: "验证并删除账户",
    deleteHelp: "需要新的邮箱验证码。账户和云端档案删除后无法恢复。本机游客档案会保留。",
    codeError: "验证码无效、已使用或已过期。", genericError: "请求未完成，请重试。", removed: "账户已删除。",
    loggedOut: "已退出。未同步的账户副本留在此设备，下次登录可重试。", close: "关闭"
  },
  "ja-JP": {
    mergeConflict: "ゲスト記録とアカウントの記録が競合したため、統合を中止しました。両方の元の記録は保持されています。",
    signIn: "ログイン", account: "アカウント", unavailable: "メールログインの試験提供は準備中です。ゲストのパスポート、訪問履歴、お気に入りは引き続き端末で使えます。",
    email: "メールアドレス", send: "確認コードをリクエスト", code: "6桁の確認コード", verify: "確認する", resend: "確認コードを再リクエスト",
    policyHelp: "メールアドレスを送信する前にデータの利用目的をご確認ください。", policy: "プライバシーポリシーと利用規約を見る",
    requested: "リクエストを受け付けました。対象のメールアドレスに確認コードが届きます。", nickname: "ニックネーム", saveName: "ニックネームを保存",
    merge: "ゲストの記録を統合", separate: "統合せずアカウントを使う", mergeHelp: "端末のパスポート、訪問、メモ、お気に入りを統合できます。ゲストの元の記録と写真は端末に残ります。",
    sync: "今すぐ同期", pending: "同期を待っている変更があります。", synced: "同期済み", logout: "ログアウトしてゲストに戻る",
    export: "アカウントのバックアップを保存", deleteStart: "アカウントを削除", deleteConfirm: "確認コードで削除",
    deleteHelp: "新しいメール確認コードが必要です。削除したアカウントとクラウドの記録は復元できません。端末のゲスト記録は保持されます。",
    codeError: "コードが無効、使用済み、または期限切れです。", genericError: "処理できませんでした。もう一度お試しください。", removed: "アカウントを削除しました。",
    loggedOut: "ログアウトしました。未同期のアカウント記録は次回ログイン時に再同期できます。", close: "閉じる"
  },
  "en-US": {
    mergeConflict: "The guest and account records conflict. The merge stopped and both originals were kept. You can export backups or continue with the account.",
    signIn: "Sign in", account: "Account", unavailable: "Email sign-in is not enabled yet. Your guest passport, visits, and saved restaurants are available on this device.",
    email: "Email", send: "Request a code", code: "Six-digit code", verify: "Verify", resend: "Request another code",
    policyHelp: "Read how account data is used before submitting your email.", policy: "View privacy policy and terms",
    requested: "Request received. Eligible pilot addresses will receive a code.", nickname: "Nickname", saveName: "Save nickname",
    merge: "Merge guest records", separate: "Use account without merging", mergeHelp: "Add this device’s guest passport, visits, notes, and favorites to your account. The original guest profile and its photos stay on this device.",
    sync: "Sync now", pending: "Changes on this device are waiting to sync.", synced: "Synced", logout: "Sign out to guest mode",
    export: "Download account backup", deleteStart: "Delete account", deleteConfirm: "Verify and delete account",
    deleteHelp: "Enter a new code from your email. Deleting the account and its cloud records is permanent. Your local guest profile stays on this device.",
    codeError: "The code is invalid, expired, or already used.", genericError: "The request could not be completed. Please try again.", removed: "Account deleted.",
    loggedOut: "Signed out. Unsynced account changes stay on this device for your next sign-in.", close: "Close"
  }
};

export function accountCopy(locale) { return locales[locale] || locales["zh-CN"]; }
