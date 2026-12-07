import type {
  AccountNotePresetId,
  BlockReasonTag,
  DryRunExemptionKey,
  KeywordMatchScope,
  KeywordRuleItem,
  ParodyDeclarationLabel,
  ReplyRestrictionKind,
  SupportedLocale,
  SuspectedFalsePositiveSignal,
  UILocaleSetting,
  UIThemeSetting,
} from './types';

export const UI_THEME_SETTINGS: readonly UIThemeSetting[] = [
  'light',
  'dark',
  'system',
] as const;

export function isUIThemeSetting(value: unknown): value is UIThemeSetting {
  return value === 'light' || value === 'dark' || value === 'system';
}

export const SUPPORTED_LOCALES: readonly SupportedLocale[] = [
  'en',
  'zh-CN',
  'zh-TW',
  'ja',
  'ko',
  'es',
  'pt',
  'fr',
  'de',
  'ru',
] as const;

export interface UILocaleOption {
  code: SupportedLocale;
  nativeLabel: string;
  chromeDir: string;
}

export const UI_LOCALE_OPTIONS: readonly UILocaleOption[] = [
  { code: 'en', nativeLabel: 'English', chromeDir: 'en' },
  { code: 'zh-CN', nativeLabel: '简体中文', chromeDir: 'zh_CN' },
  { code: 'zh-TW', nativeLabel: '繁體中文', chromeDir: 'zh_TW' },
  { code: 'ja', nativeLabel: '日本語', chromeDir: 'ja' },
  { code: 'ko', nativeLabel: '한국어', chromeDir: 'ko' },
  { code: 'es', nativeLabel: 'Español', chromeDir: 'es' },
  { code: 'pt', nativeLabel: 'Português', chromeDir: 'pt_BR' },
  { code: 'fr', nativeLabel: 'Français', chromeDir: 'fr' },
  { code: 'de', nativeLabel: 'Deutsch', chromeDir: 'de' },
  { code: 'ru', nativeLabel: 'Русский', chromeDir: 'ru' },
] as const;

const SUPPORTED_LOCALE_SET = new Set<string>(SUPPORTED_LOCALES);

export function isSupportedLocale(value: unknown): value is SupportedLocale {
  return typeof value === 'string' && SUPPORTED_LOCALE_SET.has(value);
}

export function isUILocaleSetting(value: unknown): value is UILocaleSetting {
  return value === 'auto' || isSupportedLocale(value);
}

export function detectRuntimeLanguage(): string {
  try {
    const g = globalThis as {
      chrome?: { i18n?: { getUILanguage?: () => string } };
      navigator?: { language?: string };
    };
    const chromeLang = g.chrome?.i18n?.getUILanguage?.();
    if (typeof chromeLang === 'string' && chromeLang.trim()) {
      return chromeLang.trim();
    }
    const navLang = g.navigator?.language;
    if (typeof navLang === 'string' && navLang.trim()) {
      return navLang.trim();
    }
  } catch {
    // Ignore outside browser/extension contexts
  }
  return 'en';
}

export function resolveLocale(
  setting?: UILocaleSetting,
  envLang?: string
): SupportedLocale {
  if (setting && setting !== 'auto' && isSupportedLocale(setting)) {
    return setting;
  }
  const raw = (envLang ?? detectRuntimeLanguage())
    .trim()
    .replace(/_/g, '-')
    .toLowerCase();
  if (!raw) return 'en';
  if (raw.startsWith('zh')) {
    if (
      raw.includes('tw') ||
      raw.includes('hk') ||
      raw.includes('mo') ||
      raw.includes('hant')
    ) {
      return 'zh-TW';
    }
    return 'zh-CN';
  }
  if (raw.startsWith('ja')) return 'ja';
  if (raw.startsWith('ko')) return 'ko';
  if (raw.startsWith('es')) return 'es';
  if (raw.startsWith('pt')) return 'pt';
  if (raw.startsWith('fr')) return 'fr';
  if (raw.startsWith('de')) return 'de';
  if (raw.startsWith('ru')) return 'ru';
  if (raw.startsWith('en')) return 'en';
  return 'en';
}

const BLOCK_REASON_DICT: Record<
  SupportedLocale,
  Record<BlockReasonTag, string>
> = {
  en: {
    spam: 'Spam / Flooding',
    nsfw: 'Adult / NSFW',
    scam: 'Scam / Phishing',
    ad: 'Stealth Ad / Promo',
    bot: 'AI / Bot',
    impersonation: 'Impersonator / Clone',
    ai_slop: 'AI Slop / Copypasta',
    crypto_shill: 'Token Shill / Rebate',
    other: 'Low-quality',
  },
  'zh-CN': {
    spam: '水军/刷屏',
    nsfw: '黄推/引流',
    scam: '诈骗/钓鱼',
    ad: '软广/带货',
    bot: 'AI/机器人',
    impersonation: '高仿号/李鬼',
    ai_slop: 'AI洗稿/复读',
    crypto_shill: '喊单/返佣',
    other: '低质账号',
  },
  'zh-TW': {
    spam: '水軍/洗版',
    nsfw: '色情/導流',
    scam: '詐騙/釣魚',
    ad: '軟廣/帶貨',
    bot: 'AI/機器人',
    impersonation: '高仿號/冒充',
    ai_slop: 'AI洗稿/複讀',
    crypto_shill: '喊單/返傭',
    other: '低質帳號',
  },
  ja: {
    spam: 'スパム/連投',
    nsfw: '成人向け/誘導',
    scam: '詐欺/フィッシング',
    ad: 'ステマ/宣伝',
    bot: 'AI/ボット',
    impersonation: 'なりすまし/偽物',
    ai_slop: 'AI量産/コピペ',
    crypto_shill: '仮想通貨煽り/アフィ',
    other: '低品質アカウント',
  },
  ko: {
    spam: '스팸/도배',
    nsfw: '성인/유도',
    scam: '사기/피싱',
    ad: '광고/홍보',
    bot: 'AI/봇',
    impersonation: '사칭/모방 계정',
    ai_slop: 'AI 짜깁기/복붙',
    crypto_shill: '코인 선동/레퍼럴',
    other: '저품질 계정',
  },
  es: {
    spam: 'Spam / Flood',
    nsfw: 'Adulto / NSFW',
    scam: 'Estafa / Phishing',
    ad: 'Promo encubierta',
    bot: 'IA / Bot',
    impersonation: 'Suplantación / Clon',
    ai_slop: 'IA basura / Copypasta',
    crypto_shill: 'Shill cripto / Referidos',
    other: 'Baja calidad',
  },
  pt: {
    spam: 'Spam / Flood',
    nsfw: 'Adulto / NSFW',
    scam: 'Golpe / Phishing',
    ad: 'Anúncio oculto',
    bot: 'IA / Bot',
    impersonation: 'Impostor / Clone',
    ai_slop: 'Lixo de IA / Copypasta',
    crypto_shill: 'Shill cripto / Indicação',
    other: 'Baixa qualidade',
  },
  fr: {
    spam: 'Spam / Flood',
    nsfw: 'Adulte / NSFW',
    scam: 'Arnaque / Phishing',
    ad: 'Pub déguisée',
    bot: 'IA / Bot',
    impersonation: 'Usurpateur / Clone',
    ai_slop: 'Contenu IA / Copié-collé',
    crypto_shill: 'Shill crypto / Parrainage',
    other: 'Faible qualité',
  },
  de: {
    spam: 'Spam / Flut',
    nsfw: 'NSFW / Erotik',
    scam: 'Betrug / Phishing',
    ad: 'Schleichwerbung',
    bot: 'KI / Bot',
    impersonation: 'Nachahmer / Klon',
    ai_slop: 'KI-Müll / Copy-Paste',
    crypto_shill: 'Krypto-Shill / Referral',
    other: 'Niedrige Qualität',
  },
  ru: {
    spam: 'Спам / Флуд',
    nsfw: '18+ / Трафик',
    scam: 'Скам / Фишинг',
    ad: 'Скрытая реклама',
    bot: 'ИИ / Бот',
    impersonation: 'Клон / Фейк',
    ai_slop: 'ИИ-мусор / Копипаста',
    crypto_shill: 'Крипто-шилл / Рефералки',
    other: 'Низкое качество',
  },
};

export function getBlockReasonLabels(
  locale: SupportedLocale
): Record<BlockReasonTag, string> {
  return Object.prototype.hasOwnProperty.call(BLOCK_REASON_DICT, locale)
    ? BLOCK_REASON_DICT[locale]
    : BLOCK_REASON_DICT.en;
}

const SUSPECTED_SIGNAL_DICT: Record<
  SupportedLocale,
  Record<SuspectedFalsePositiveSignal, string>
> = {
  en: {
    high_followers: '5k+ followers',
    follower_reply: 'Follows you',
    high_likes: 'High-like reply',
    quote_comment: 'Quote commentary',
    trusted_context: 'Active thread',
  },
  'zh-CN': {
    high_followers: '高粉账号 (5k+)',
    follower_reply: '关注你的粉丝',
    high_likes: '高赞回复',
    quote_comment: '带评引用贴',
    trusted_context: '真实讨论上下文',
  },
  'zh-TW': {
    high_followers: '高粉帳號 (5k+)',
    follower_reply: '跟隨你的粉絲',
    high_likes: '高讚回覆',
    quote_comment: '帶評引用貼文',
    trusted_context: '真實討論脈絡',
  },
  ja: {
    high_followers: 'フォロワー5,000+',
    follower_reply: 'フォロワーからの返信',
    high_likes: '高評価リプ',
    quote_comment: 'コメント付き引用',
    trusted_context: '会話コンテキスト',
  },
  ko: {
    high_followers: '팔로워 5,000+',
    follower_reply: '나를 팔로우함',
    high_likes: '고공감 답글',
    quote_comment: '의견 있는 인용글',
    trusted_context: '실제 대화 맥락',
  },
  es: {
    high_followers: '5k+ seguidores',
    follower_reply: 'Te sigue',
    high_likes: 'Respuesta popular',
    quote_comment: 'Cita comentada',
    trusted_context: 'Hilo activo',
  },
  pt: {
    high_followers: '5k+ seguidores',
    follower_reply: 'Segue você',
    high_likes: 'Resposta curtida',
    quote_comment: 'Citação comentada',
    trusted_context: 'Conversa ativa',
  },
  fr: {
    high_followers: '5k+ abonnés',
    follower_reply: 'Vous suit',
    high_likes: 'Réponse populaire',
    quote_comment: 'Citation commentée',
    trusted_context: 'Discussion active',
  },
  de: {
    high_followers: '5.000+ Follower',
    follower_reply: 'Folgt dir',
    high_likes: 'Beliebte Antwort',
    quote_comment: 'Kommentiertes Zitat',
    trusted_context: 'Aktive Diskussion',
  },
  ru: {
    high_followers: '5k+ подписчиков',
    follower_reply: 'Читает вас',
    high_likes: 'Популярный ответ',
    quote_comment: 'Цитата с мнением',
    trusted_context: 'Живое обсуждение',
  },
};

export function getSuspectedSignalLabels(
  locale: SupportedLocale
): Record<SuspectedFalsePositiveSignal, string> {
  return Object.prototype.hasOwnProperty.call(SUSPECTED_SIGNAL_DICT, locale)
    ? SUSPECTED_SIGNAL_DICT[locale]
    : SUSPECTED_SIGNAL_DICT.en;
}

const DRY_RUN_EXEMPTION_DICT: Record<
  SupportedLocale,
  Record<DryRunExemptionKey, string>
> = {
  en: {
    viewer_self: 'Exempted: your own post or reply (viewerUid)',
    whitelist: 'Exempted: account is on your explicit allowlist',
    bookmarks_scene: 'Exempted: Bookmarks scene only strips promoted ads',
    notifications_scene:
      'Exempted: Notifications scene only strips promoted ads',
    scene_bypass: 'Exempted: scene mode is set to Bypass',
    followed_author: 'Exempted: account you follow',
    follower_reply: 'Exempted: link-free reply from a follower',
    own_post_reply: 'Exempted: link-free reader reply on your own post',
    conversation_trusted: 'Exempted: trusted conversation thread branch',
    self_thread: 'Exempted: author self-reply thread',
    nested_reply: 'Exempted: nested multi-turn reply',
    high_like_reply: 'Exempted: high-like quality reply',
    substantive_quote: 'Exempted: Quote Tweet with substantive commentary',
    creator_bio_substantive: 'Exempted: creator multi-link bio with substantive reply',
    institutional_verified: 'Exempted: verified Business / Government organization',
    parody_declared: 'Exempted: declared Parody / Fan account without phishing lures',
    alt_text_substantive: 'Exempted: media reply with descriptive accessibility alt-text',
    quoted_citation: 'Exempted: quoted/cited phrase desensitized in reply',
    zh_ja_script_corrected: 'Exempted: Han-only post corrected from ja to zh',
    keyword_exclude_word: 'Exempted: matched custom keyword exclude word',
    daily_avg_reply_exempt: 'Exempted: lifetime daily average skipped in replies',
    daily_avg_high_followers: 'Exempted: lifetime daily average skipped for 5k+ followers',
  },
  'zh-CN': {
    viewer_self: '已豁免：本人发布的推文或回复',
    whitelist: '已豁免：账号位于本地白名单',
    bookmarks_scene: '已豁免：书签页默认免拦（仅去推广广告）',
    notifications_scene: '已豁免：通知页默认免拦（仅去推广广告）',
    scene_bypass: '已豁免：当前场景已设为免拦放行',
    followed_author: '已豁免：你已关注的账号',
    follower_reply: '已豁免：关注你的粉丝无外链互动',
    own_post_reply: '已豁免：本人主贴下的读者无外链互动',
    conversation_trusted: '已豁免：楼主/关注人参与的受信任对话串',
    self_thread: '已豁免：作者自回复连载长推串（Self-Thread）',
    nested_reply: '已豁免：楼中楼多轮上下文回复',
    high_like_reply: '已豁免：高赞优质无外链评论',
    substantive_quote: '已豁免：受保护账号带实质评论的引用贴',
    creator_bio_substantive: '已豁免：创作者聚合主页外链但正文有实质评论',
    institutional_verified: '已豁免：金标企业 / 灰标机构认证号',
    parody_declared: '已豁免：已声明恶搞/粉丝号且无钓鱼导流特征',
    alt_text_substantive: '已豁免：含实质无障碍描述（Alt Text）的图片回复',
    quoted_citation: '已豁免：评论区引号/书名号举例语境降敏',
    zh_ja_script_corrected: '已豁免：含汉字无假名推文自动按中文（zh）纠偏',
    keyword_exclude_word: '已豁免：命中自定义关键词的排除词（例外词）',
    daily_avg_reply_exempt: '已豁免：评论区默认跳过历史终身日均检查',
    daily_avg_high_followers: '已豁免：粉丝数达标免除历史终身日均检查',
  },
  'zh-TW': {
    viewer_self: '已豁免：本人發布的推文或回覆',
    whitelist: '已豁免：帳號位於本地白名單',
    bookmarks_scene: '已豁免：書籤頁預設免攔（僅去推廣廣告）',
    notifications_scene: '已豁免：通知頁預設免攔（僅去推廣廣告）',
    scene_bypass: '已豁免：目前場景已設為免攔放行',
    followed_author: '已豁免：你已跟隨的帳號',
    follower_reply: '已豁免：跟隨你的粉絲無外鏈互動',
    own_post_reply: '已豁免：本人主貼下的讀者無外鏈互動',
    conversation_trusted: '已豁免：樓主/跟隨帳號參與的受信任對話串',
    self_thread: '已豁免：作者自回覆連載長推串（Self-Thread）',
    nested_reply: '已豁免：樓中樓多輪脈絡回覆',
    high_like_reply: '已豁免：高讚優質無外鏈回覆',
    substantive_quote: '已豁免：受保護帳號帶實質評論的引用貼文',
    creator_bio_substantive: '已豁免：創作者聚合主頁外鏈但內文具實質評論',
    institutional_verified: '已豁免：金標企業 / 灰標機構認證號',
    parody_declared: '已豁免：已聲明惡搞/粉絲號且無釣魚導流特徵',
    alt_text_substantive: '已豁免：含實質無障礙描述（Alt Text）的圖片回覆',
    quoted_citation: '已豁免：回覆區引號/書名號舉例語境降敏',
    zh_ja_script_corrected: '已豁免：含漢字無假名推文自動按中文（zh）糾偏',
    keyword_exclude_word: '已豁免：命中自訂關鍵字的排除詞（例外詞）',
    daily_avg_reply_exempt: '已豁免：回覆區預設略過歷史終身日均檢查',
    daily_avg_high_followers: '已豁免：粉絲數達標免除歷史終身日均檢查',
  },
  ja: {
    viewer_self: '除外：自分のポスト・返信（viewerUid）',
    whitelist: '除外：ホワイトリスト登録アカウント',
    bookmarks_scene: '除外：ブックマーク画面はプロモ広告のみ除去',
    notifications_scene: '除外：通知画面はプロモ広告のみ除去',
    scene_bypass: '除外：対象シーンがスルー設定',
    followed_author: '除外：フォロー中のアカウント',
    follower_reply: '除外：フォロワーからの外部リンクなし返信',
    own_post_reply: '除外：自分のポストへの外部リンクなし返信',
    conversation_trusted: '除外：投稿主やフォロー中が参加する会話スレッド',
    self_thread: '除外：投稿者自身の連投スレッド（Self-Thread）',
    nested_reply: '除外：2階層目以降の会話返信',
    high_like_reply: '除外：高評価の良質返信',
    substantive_quote: '除外：保護対象アカウントのコメント付き引用',
    creator_bio_substantive: '除外：集約リンク持ちクリエイターの通常長文返信',
    institutional_verified: '除外：金バッジ企業／グレーバッジ公的機関',
    parody_declared: '除外：パロディ／ファン明記アカウント（誘導なし）',
    alt_text_substantive: '除外：説明的な代替テキスト（Alt）付き画像返信',
    quoted_citation: '除外：返信内の引用符・括弧による例示表現',
    zh_ja_script_corrected: '除外：かなを含まない漢字文を中国語（zh）に補正',
    keyword_exclude_word: '除外：カスタムキーワードの除外語に一致',
    daily_avg_reply_exempt: '除外：返信欄では通算日平均チェックをスキップ',
    daily_avg_high_followers: '除外：フォロワー数基準により通算日平均を免除',
  },
  ko: {
    viewer_self: '예외 적용: 내가 작성한 게시물/답글',
    whitelist: '예외 적용: 허용 목록(화이트리스트) 계정',
    bookmarks_scene: '예외 적용: 북마크 화면은 프로모션 광고만 숨김',
    notifications_scene: '예외 적용: 알림 화면은 프로모션 광고만 숨김',
    scene_bypass: '예외 적용: 현재 화면 모드가 통과(Bypass)로 설정됨',
    followed_author: '예외 적용: 내가 팔로우하는 계정',
    follower_reply: '예외 적용: 나를 팔로우하는 사용자의 링크 없는 답글',
    own_post_reply: '예외 적용: 내 게시글에 달린 링크 없는 독자 답글',
    conversation_trusted: '예외 적용: 작성자/팔로잉이 참여한 신뢰 대화 스레드',
    self_thread: '예외 적용: 작성자 본인 연재 타래(Self-Thread)',
    nested_reply: '예외 적용: 대댓글 다회차 대화 맥락',
    high_like_reply: '예외 적용: 높은 공감을 받은 양질의 답글',
    substantive_quote: '예외 적용: 보호 계정의 실질적 의견이 담긴 인용글',
    creator_bio_substantive: '예외 적용: 멀티링크 크리에이터의 정상 의견 답글',
    institutional_verified: '예외 적용: 골드(기업) / 그레이(기관) 공식 인증 계정',
    parody_declared: '예외 적용: 패러디/팬 명시 계정 (피싱 유도 없음)',
    alt_text_substantive: '예외 적용: 설명적인 대체 텍스트(Alt)가 있는 이미지 답글',
    quoted_citation: '예외 적용: 답글 내 따옴표 인용 예시 표현 감도 완화',
    zh_ja_script_corrected: '예외 적용: 가나 없는 한자 게시물을 중국어(zh)로 보정',
    keyword_exclude_word: '예외 적용: 사용자 키워드의 제외어(예외어) 일치',
    daily_avg_reply_exempt: '예외 적용: 답글 영역에서 누적 일평균 검사 제외',
    daily_avg_high_followers: '예외 적용: 팔로워 기준 충족으로 누적 일평균 면제',
  },
  es: {
    viewer_self: 'Exento: tu propia publicación o respuesta',
    whitelist: 'Exento: cuenta en tu lista blanca',
    bookmarks_scene: 'Exento: Guardados solo oculta anuncios promocionados',
    notifications_scene:
      'Exento: Notificaciones solo oculta anuncios promocionados',
    scene_bypass: 'Exento: escena configurada en modo omitir',
    followed_author: 'Exento: cuenta que sigues',
    follower_reply: 'Exento: respuesta sin enlaces de un seguidor',
    own_post_reply: 'Exento: respuesta sin enlaces en tu propia publicación',
    conversation_trusted: 'Exento: rama de conversación de confianza',
    self_thread: 'Exento: hilo propio del autor (Self-Thread)',
    nested_reply: 'Exento: subrespuesta anidada en conversación',
    high_like_reply: 'Exento: respuesta destacada con muchos Me gusta',
    substantive_quote: 'Exento: cita con comentario sustantivo',
    creator_bio_substantive: 'Exento: creador con multienlace y respuesta sustantiva',
    institutional_verified: 'Exento: organización verificada (Business / Government)',
    parody_declared: 'Exento: cuenta declarada de parodia/fans sin phishing',
    alt_text_substantive: 'Exento: imagen con texto alternativo (Alt) descriptivo',
    quoted_citation: 'Exento: cita entre comillas desensibilizada en respuesta',
    zh_ja_script_corrected: 'Exento: texto Han sin kana corregido de ja a zh',
    keyword_exclude_word: 'Exento: coincide con palabra de exclusión',
    daily_avg_reply_exempt: 'Exento: media histórica omitida en respuestas',
    daily_avg_high_followers: 'Exento: media histórica omitida por seguidores',
  },
  pt: {
    viewer_self: 'Isento: sua própria publicação ou resposta',
    whitelist: 'Isento: conta na sua lista de permissões',
    bookmarks_scene: 'Isento: Itens salvos remove apenas anúncios',
    notifications_scene: 'Isento: Notificações remove apenas anúncios',
    scene_bypass: 'Isento: cena configurada para ignorar filtros',
    followed_author: 'Isento: conta que você segue',
    follower_reply: 'Isento: resposta sem links de um seguidor',
    own_post_reply: 'Isento: resposta sem links na sua própria publicação',
    conversation_trusted: 'Isento: ramo de conversa confiável',
    self_thread: 'Isento: sequência própria do autor (Self-Thread)',
    nested_reply: 'Isento: resposta aninhada na conversa',
    high_like_reply: 'Isento: resposta de qualidade muito curtida',
    substantive_quote: 'Isento: post citado com comentário substantivo',
    creator_bio_substantive: 'Isento: criador com multilink na bio e resposta substantiva',
    institutional_verified: 'Isento: organização verificada (Business / Government)',
    parody_declared: 'Isento: conta declarada de paródia/fã sem golpes',
    alt_text_substantive: 'Isento: resposta com imagem e texto alternativo (Alt) descritivo',
    quoted_citation: 'Isento: trecho entre aspas suavizado na resposta',
    zh_ja_script_corrected: 'Isento: texto Han sem kana corrigido de ja para zh',
    keyword_exclude_word: 'Isento: corresponde a palavra de exclusão',
    daily_avg_reply_exempt: 'Isento: média histórica ignorada nas respostas',
    daily_avg_high_followers: 'Isento: média histórica dispensada por seguidores',
  },
  fr: {
    viewer_self: 'Exempté : votre propre publication ou réponse',
    whitelist: 'Exempté : compte dans votre liste blanche',
    bookmarks_scene: 'Exempté : les Signets retirent uniquement les publicités',
    notifications_scene:
      'Exempté : les Notifications retirent uniquement les publicités',
    scene_bypass: 'Exempté : scène configurée en contournement',
    followed_author: 'Exempté : compte que vous suivez',
    follower_reply: 'Exempté : réponse sans lien d’un abonné',
    own_post_reply: 'Exempté : réponse sans lien sous votre propre post',
    conversation_trusted: 'Exempté : branche de discussion de confiance',
    self_thread: 'Exempté : fil continu de l’auteur (Self-Thread)',
    nested_reply: 'Exempté : sous-réponse imbriquée',
    high_like_reply: 'Exempté : réponse appréciée à fort taux de J’aime',
    substantive_quote: 'Exempté : citation avec commentaire substantiel',
    creator_bio_substantive: 'Exempté : créateur multi-lien avec réponse substantielle',
    institutional_verified: 'Exempté : organisation certifiée (Business / Government)',
    parody_declared: 'Exempté : compte parodique / fan déclaré sans hameçonnage',
    alt_text_substantive: 'Exempté : image avec texte alternatif (Alt) descriptif',
    quoted_citation: 'Exempté : expression citée entre guillemets en réponse',
    zh_ja_script_corrected: 'Exempté : texte Han sans kana corrigé de ja vers zh',
    keyword_exclude_word: 'Exempté : mot d’exclusion détecté',
    daily_avg_reply_exempt: 'Exempté : moyenne historique ignorée en réponse',
    daily_avg_high_followers: 'Exempté : moyenne historique levée selon les abonnés',
  },
  de: {
    viewer_self: 'Ausgenommen: eigener Beitrag oder eigene Antwort',
    whitelist: 'Ausgenommen: Konto auf deiner Positivliste',
    bookmarks_scene: 'Ausgenommen: Lesezeichen entfernen nur Werbeanzeigen',
    notifications_scene:
      'Ausgenommen: Mitteilungen entfernen nur Werbeanzeigen',
    scene_bypass: 'Ausgenommen: Szenenmodus auf Durchlassen gesetzt',
    followed_author: 'Ausgenommen: Konto, dem du folgst',
    follower_reply: 'Ausgenommen: linkfreie Antwort eines Followers',
    own_post_reply: 'Ausgenommen: linkfreie Leserantwort unter eigenem Beitrag',
    conversation_trusted: 'Ausgenommen: vertrauenswürdiger Gesprächszweig',
    self_thread: 'Ausgenommen: eigener Thread des Autors (Self-Thread)',
    nested_reply: 'Ausgenommen: verschachtelte Unterantwort',
    high_like_reply: 'Ausgenommen: stark gelikte Qualitätsantwort',
    substantive_quote: 'Ausgenommen: Zitat mit inhaltlichem Kommentar',
    creator_bio_substantive: 'Ausgenommen: Creator-Sammellink mit inhaltlicher Antwort',
    institutional_verified: 'Ausgenommen: verifizierte Organisation (Business / Government)',
    parody_declared: 'Ausgenommen: deklariertes Parodie-/Fan-Konto ohne Phishing',
    alt_text_substantive: 'Ausgenommen: Bild-Antwort mit aussagekräftigem Alt-Text',
    quoted_citation: 'Ausgenommen: zitiertes Beispiel in Anführungszeichen',
    zh_ja_script_corrected: 'Ausgenommen: Han-Text ohne Kana von ja auf zh korrigiert',
    keyword_exclude_word: 'Ausgenommen: Ausschlusswort des Stichworts erkannt',
    daily_avg_reply_exempt: 'Ausgenommen: Tagesschnitt in Antworten übersprungen',
    daily_avg_high_followers: 'Ausgenommen: Tagesschnitt dank Followerzahl erlassen',
  },
  ru: {
    viewer_self: 'Исключение: ваш собственный пост или ответ',
    whitelist: 'Исключение: аккаунт в белом списке',
    bookmarks_scene: 'Исключение: в Закладках скрывается только реклама',
    notifications_scene:
      'Исключение: в Уведомлениях скрывается только реклама',
    scene_bypass: 'Исключение: для раздела включён пропуск фильтров',
    followed_author: 'Исключение: вы читаете этот аккаунт',
    follower_reply: 'Исключение: ответ подписчика без внешних ссылок',
    own_post_reply: 'Исключение: ответ без ссылок под вашим постом',
    conversation_trusted: 'Исключение: доверенная ветка обсуждения',
    self_thread: 'Исключение: авторский тред (Self-Thread)',
    nested_reply: 'Исключение: вложенный ответ в диалоге',
    high_like_reply: 'Исключение: популярный ответ с высокой оценкой',
    substantive_quote: 'Исключение: цитата с содержательным комментарием',
    creator_bio_substantive: 'Исключение: автор с мультиссылкой и развёрнутым ответом',
    institutional_verified: 'Исключение: подтверждённая организация (Business / Government)',
    parody_declared: 'Исключение: заявленный пародийный/фан-аккаунт без фишинга',
    alt_text_substantive: 'Исключение: медиа-ответ с подробным Alt-описанием',
    quoted_citation: 'Исключение: цитируемый пример в кавычках в ответе',
    zh_ja_script_corrected: 'Исключение: текст с иероглифами без каны исправлен с ja на zh',
    keyword_exclude_word: 'Исключение: сработало слово-исключение',
    daily_avg_reply_exempt: 'Исключение: средний дневной порог отключён в ответах',
    daily_avg_high_followers: 'Исключение: дневной порог снят по числу подписчиков',
  },
};

export function getDryRunExemptionLabels(
  locale: SupportedLocale
): Record<DryRunExemptionKey, string> {
  return Object.prototype.hasOwnProperty.call(DRY_RUN_EXEMPTION_DICT, locale)
    ? DRY_RUN_EXEMPTION_DICT[locale]
    : DRY_RUN_EXEMPTION_DICT.en;
}

const TWEET_LANGUAGE_NAMES: Record<SupportedLocale, Record<string, string>> = {
  en: {
    zh: 'Chinese',
    en: 'English',
    ja: 'Japanese',
    ko: 'Korean',
    es: 'Spanish',
    fr: 'French',
    de: 'German',
    pt: 'Portuguese',
    ru: 'Russian',
    ar: 'Arabic',
    hi: 'Hindi',
    th: 'Thai',
    vi: 'Vietnamese',
    id: 'Indonesian',
    tr: 'Turkish',
  },
  'zh-CN': {
    zh: '中文',
    en: '英语',
    ja: '日语',
    ko: '韩语',
    es: '西班牙语',
    fr: '法语',
    de: '德语',
    pt: '葡萄牙语',
    ru: '俄语',
    ar: '阿拉伯语',
    hi: '印地语',
    th: '泰语',
    vi: '越南语',
    id: '印尼语',
    tr: '土耳其语',
  },
  'zh-TW': {
    zh: '中文',
    en: '英語',
    ja: '日語',
    ko: '韓語',
    es: '西班牙語',
    fr: '法語',
    de: '德語',
    pt: '葡萄牙語',
    ru: '俄語',
    ar: '阿拉伯語',
    hi: '印地語',
    th: '泰語',
    vi: '越南語',
    id: '印尼語',
    tr: '土耳其語',
  },
  ja: {
    zh: '中国語',
    en: '英語',
    ja: '日本語',
    ko: '韓国語',
    es: 'スペイン語',
    fr: 'フランス語',
    de: 'ドイツ語',
    pt: 'ポルトガル語',
    ru: 'ロシア語',
    ar: 'アラビア語',
    hi: 'ヒンディー語',
    th: 'タイ語',
    vi: 'ベトナム語',
    id: 'インドネシア語',
    tr: 'トルコ語',
  },
  ko: {
    zh: '중국어',
    en: '영어',
    ja: '일본어',
    ko: '한국어',
    es: '스페인어',
    fr: '프랑스어',
    de: '독일어',
    pt: '포르투갈어',
    ru: '러시아어',
    ar: '아랍어',
    hi: '힌디어',
    th: '태국어',
    vi: '베트남어',
    id: '인도네시아어',
    tr: '튀르키예어',
  },
  es: {
    zh: 'Chino',
    en: 'Inglés',
    ja: 'Japonés',
    ko: 'Coreano',
    es: 'Español',
    fr: 'Francés',
    de: 'Alemán',
    pt: 'Portugués',
    ru: 'Ruso',
    ar: 'Árabe',
    hi: 'Hindi',
    th: 'Tailandés',
    vi: 'Vietnamita',
    id: 'Indonesio',
    tr: 'Turco',
  },
  pt: {
    zh: 'Chinês',
    en: 'Inglês',
    ja: 'Japonês',
    ko: 'Coreano',
    es: 'Espanhol',
    fr: 'Francês',
    de: 'Alemão',
    pt: 'Português',
    ru: 'Russo',
    ar: 'Árabe',
    hi: 'Hindi',
    th: 'Tailandês',
    vi: 'Vietnamita',
    id: 'Indonésio',
    tr: 'Turco',
  },
  fr: {
    zh: 'Chinois',
    en: 'Anglais',
    ja: 'Japonais',
    ko: 'Coréen',
    es: 'Espagnol',
    fr: 'Français',
    de: 'Allemand',
    pt: 'Portugais',
    ru: 'Russe',
    ar: 'Arabe',
    hi: 'Hindi',
    th: 'Thaï',
    vi: 'Vietnamien',
    id: 'Indonésien',
    tr: 'Turc',
  },
  de: {
    zh: 'Chinesisch',
    en: 'Englisch',
    ja: 'Japanisch',
    ko: 'Koreanisch',
    es: 'Spanisch',
    fr: 'Französisch',
    de: 'Deutsch',
    pt: 'Portugiesisch',
    ru: 'Russisch',
    ar: 'Arabisch',
    hi: 'Hindi',
    th: 'Thailändisch',
    vi: 'Vietnamesisch',
    id: 'Indonesisch',
    tr: 'Türkisch',
  },
  ru: {
    zh: 'Китайский',
    en: 'Английский',
    ja: 'Японский',
    ko: 'Корейский',
    es: 'Испанский',
    fr: 'Французский',
    de: 'Немецкий',
    pt: 'Португальский',
    ru: 'Русский',
    ar: 'Арабский',
    hi: 'Хинди',
    th: 'Тайский',
    vi: 'Вьетнамский',
    id: 'Индонезийский',
    tr: 'Турецкий',
  },
};

export function getTweetLanguageLabel(
  code: string,
  locale: SupportedLocale
): string {
  const clean = code.toLowerCase().trim();
  const dict = Object.prototype.hasOwnProperty.call(
    TWEET_LANGUAGE_NAMES,
    locale
  )
    ? TWEET_LANGUAGE_NAMES[locale]
    : undefined;
  if (dict && Object.prototype.hasOwnProperty.call(dict, clean)) {
    return dict[clean]!;
  }
  if (Object.prototype.hasOwnProperty.call(TWEET_LANGUAGE_NAMES.en, clean)) {
    return TWEET_LANGUAGE_NAMES.en[clean]!;
  }
  return clean.toUpperCase();
}

const CLOUD_KEYWORD_NOTES: Record<SupportedLocale, Record<string, string>> = {
  en: {
    'cloud-cliche-trivia-1': 'Cliché: Pseudo-trivia farm posts ("Fun fact / Did you know")',
    'cloud-cliche-hottake-1': 'Ragebait: Provocative "Hot take / Unpopular truth" hooks',
    'cloud-cliche-clickbait-1': 'Clickbait: "99% don’t know / Delete before banned" shock hooks',
    'cloud-cliche-breaking-1': 'Fake urgency: "BREAKING 🚨 / Just in" impression farming',
    'cloud-cliche-guru-1': 'Hustle-bro clichés: "Monetize mindset / Info gap / Wealth code"',
    'cloud-cliche-aislop-cn-1': 'Content farm: "Compiled all night / Ultimate bookmark thread"',
    'cloud-cliche-emotion-1': 'Low-effort vent clichés & viral melodrama slang',
    'cloud-cliche-aislop-en-1': 'English bait: "Hot take / Unpopular opinion / Illegal to know"',
    'cloud-cliche-ai-reply-1': 'Reply bots: Leaked AI prompts & "Check my pinned tweet" funnels',
    'cloud-crypto-trading-1': 'Crypto trading: Perps liquidation hype, whale alerts & ticker spam',
    'cloud-crypto-meme-1': 'Memecoins: pump.fun, DEX links & contract address (CA:) shilling',
    'cloud-crypto-airdrop-1': 'Airdrop farming: Zero-cost testnet guides & sybil-hunting threads',
    'cloud-scam-crypto-1': 'Crypto scam: Fake token claims & "100x guaranteed win-rate" signals',
    'cloud-scam-rebate-1': 'Exchange referrals: High fee-rebate & invite-code spam',
    'cloud-follow-cn-1': 'Follow-back pods: Chinese mutual-follow & Blue-check boost rings',
    'cloud-follow-intl-1': 'Global follow pods: "F4F / Follow Back 100% / 相互フォロー / 맞팔"',
    'cloud-nsfw-bio-1': 'Adult funnel: OnlyFans, Fansly & cam-site subscription links',
    'cloud-nsfw-bio-2': 'NSFW bait: "Secret link in pinned / DM for perks" adult spam',
    'cloud-scam-support-1': 'Phishing support: Fake wallet/exchange help-desk & recovery tickets',
    'cloud-scam-trojan-1': 'Malware links: Fake Telegram localization packs & cracked installers',
    'cloud-spam-tg-1': 'Private funnel: Secret Telegram invite links in profile/URLs',
    'cloud-scam-whatsapp-1': 'Pig-butchering funnel: Direct WhatsApp / LINE chat jump links',
    'cloud-gambling-cn-1': 'Online gambling: Casino sign-up bonus & hash-betting promos',
    'cloud-blackmarket-1': 'Illicit trade: USDT laundering, SMS farms & bulk account sales',
    'cloud-follow-ja-1': 'Japanese follow pods: Mutual-follow & guaranteed follow-back ("相互フォロー / フォロバ100")',
    'cloud-scam-ja-1': 'Japanese giveaway & side-hustle scams: Cash-drop baits & LINE funnels',
    'cloud-nsfw-ja-1': 'Japanese NSFW funnels: Secret-account ("裏垢女子") & pinned-video adult bait',
    'cloud-follow-ko-1': 'Korean follow pods: Mutual-follow & like-back tags ("선팔맞팔 / 맞팔환영")',
    'cloud-scam-ko-1': 'Korean investment & gambling spam: Signal rooms, "free bonus" & betting promos',
    'cloud-nsfw-ko-1': 'Korean NSFW funnels: Escort ads & profile adult-video links',
    'cloud-follow-es-1': 'Spanish follow pods: "Sígueme y te sigo / Follow x Follow" mutual-follow spam',
    'cloud-scam-es-1': 'Spanish scam & hustle funnels: Guaranteed profit, VIP signals & "comment info" bait',
    'cloud-nsfw-es-1': 'Spanish NSFW funnels: "Página azul", paid packs & exclusive bio-link bait',
    'cloud-follow-pt-1': 'Portuguese follow pods: "Sigo de volta / SDV 100%" mutual-follow spam',
    'cloud-scam-pt-1': 'Portuguese scam & betting spam: Instant Pix baits, casino "paying hours" & VIP signals',
    'cloud-nsfw-pt-1': 'Portuguese NSFW funnels: Exclusive +18 bio links, Privacy & DM pack promos',
    'cloud-follow-fr-1': 'French follow pods: "Je rends les follows / Abonne-toi je rends" spam',
    'cloud-scam-fr-1': 'French scam & bait: Guaranteed profits, VIP trading signals & comment-to-DM funnels',
    'cloud-nsfw-fr-1': 'French NSFW funnels: MYM/OnlyFans bio pointers & private-media DM bait',
    'cloud-follow-de-1': 'German follow pods: "Ich folge zurück / Gegenseitig folgen" mutual-follow spam',
    'cloud-scam-de-1': 'German scam & signal funnels: Guaranteed returns, fast-money & VIP Telegram groups',
    'cloud-nsfw-de-1': 'German NSFW funnels: Exclusive bio-link & BestFans/DM adult-media bait',
    'cloud-follow-ru-1': 'Russian follow pods: Mutual-follow & guaranteed follow-back ("Взаимная подписка")',
    'cloud-scam-ru-1': 'Russian scam & betting spam: Account-pumping, guaranteed income, fixed matches & casino promos',
    'cloud-nsfw-ru-1': 'Russian NSFW funnels: "Full in bio", private-channel & adult-media DM bait',
  },
  'zh-CN': {
    'cloud-cliche-trivia-1': '营销套话：「冷知识 / 热知识」伪科普起号帖',
    'cloud-cliche-hottake-1': '引战套话：「暴论 / 说句得罪人的话」情绪挑拨帖',
    'cloud-cliche-clickbait-1': '震惊标题党：「99%的人不知道 / 细思极恐 / 删前速看」',
    'cloud-cliche-breaking-1': '伪突发钩子：「刚刚突发 / 天塌了 / BREAKING 🚨」流量帖',
    'cloud-cliche-guru-1': '焦虑割韭菜：「认知变现 / 打破信息差 / 搞钱思维」成功学',
    'cloud-cliche-aislop-cn-1': '洗稿干货党：「熬夜整理 / 保姆级喂饭 / 强烈建议收藏」',
    'cloud-cliche-emotion-1': '情绪口水帖：「家人们谁懂啊 / 集美们避雷 / 真的会谢」',
    'cloud-cliche-aislop-en-1': '英文水贴：「Hot take / Unpopular opinion / Illegal to know」',
    'cloud-cliche-ai-reply-1': '评论区水军：AI 提示词穿帮与主页导流套话',
    'cloud-crypto-trading-1': '币圈看盘：炒币黑话、永续合约与行情喊单',
    'cloud-crypto-meme-1': '币圈土狗：Meme 冲狗、pump.fun 与合约地址刷屏',
    'cloud-crypto-airdrop-1': '币圈撸毛：空投交互教程、测试网领水与防女巫',
    'cloud-scam-crypto-1': '币圈诈骗：假空投领币与「百倍币 / 胜率90%」带单盘',
    'cloud-scam-rebate-1': '币圈拉新：交易所高额手续费返佣与邀请码刷屏',
    'cloud-follow-cn-1': '互关增粉：「诚信互关 / 有粉必回 / 蓝标互助」涨粉党',
    'cloud-follow-intl-1': '海外互关：「F4F / Follow Back / 相互フォロー」互粉党',
    'cloud-nsfw-bio-1': '色情导流：OnlyFans / Fansly 等成人订阅平台链接',
    'cloud-nsfw-bio-2': '色情导流：「置顶有福利 / 同城可约 / 吃瓜合集」擦边话术',
    'cloud-scam-support-1': '钓鱼客服：评论区假冒钱包或平台官方工单',
    'cloud-scam-trojan-1': '木马钓鱼：假冒电报「中文汉化包」与破解软件毒链',
    'cloud-spam-tg-1': '私域导流：简介挂私密电报群链接小号',
    'cloud-scam-whatsapp-1': '杀猪盘导流：WhatsApp / LINE 私聊跳转链接',
    'cloud-gambling-cn-1': '网络博彩：「注册送彩金 / 哈希竞猜 / AG真人」赌博引流',
    'cloud-blackmarket-1': '黑灰产交易：USDT 跑分洗钱、接码与批发卖号',
    'cloud-follow-ja-1': '日文互关：「相互フォロー / フォロバ100」互粉涨粉党',
    'cloud-scam-ja-1': '日文撒钱/副业诈骗：现金配布、日结兼职与 LINE 导流',
    'cloud-nsfw-ja-1': '日文色情导流：「裏垢女子」与置顶成人视频外链诱饵',
    'cloud-follow-ko-1': '韩文互关：「선팔맞팔 / 맞팔환영」互粉互赞刷量',
    'cloud-scam-ko-1': '韩文喊单/博彩诈骗：免费带单房、注册送彩金与私彩推广',
    'cloud-nsfw-ko-1': '韩文色情导流：援交广告与主页成人视频外链',
    'cloud-follow-es-1': '西语互关：「Sígueme y te sigo / Follow x Follow」互粉党',
    'cloud-scam-es-1': '西语暴利/带单诈骗：稳赚收益、VIP 信号与评论回复引流',
    'cloud-nsfw-es-1': '西语色情导流：「Página azul」、私信卖图包与简介成人外链',
    'cloud-follow-pt-1': '葡语互关：「Sigo de volta / SDV 100%」互粉刷粉党',
    'cloud-scam-pt-1': '葡语诈骗/博彩：Pix 秒到账诱饵、赌场爆分时段与 VIP 信号群',
    'cloud-nsfw-pt-1': '葡语色情导流：简介 18+ 专属外链、Privacy 与私信卖包',
    'cloud-follow-fr-1': '法语互关：「Je rends les follows / Abonne-toi je rends」互粉党',
    'cloud-scam-fr-1': '法语暴利/喊单诈骗：保证收益、VIP 交易信号与评论私信导流',
    'cloud-nsfw-fr-1': '法语色情导流：MYM/OnlyFans 简介导流与私信成人媒体诱饵',
    'cloud-follow-de-1': '德语互关：「Ich folge zurück / Gegenseitig folgen」互粉党',
    'cloud-scam-de-1': '德语诈骗/信号群：保证回报、快速赚钱与 VIP 电报信号群',
    'cloud-nsfw-de-1': '德语色情导流：简介专属成人外链与 BestFans/私信导流',
    'cloud-follow-ru-1': '俄语互关：「Взаимная подписка」互粉与 100% 回关刷粉党',
    'cloud-scam-ru-1': '俄语诈骗/博彩：代操翻倍、稳赚收益、假球内幕与赌场彩金',
    'cloud-nsfw-ru-1': '俄语色情导流：「完整版见简介」、私密频道与私信成人诱饵',
  },
  'zh-TW': {
    'cloud-cliche-trivia-1': '行銷套話：「冷知識 / 熱知識」偽科普起號貼文',
    'cloud-cliche-hottake-1': '引戰套話：「暴論 / 說句得罪人的話」情緒挑撥貼文',
    'cloud-cliche-clickbait-1': '震驚標題黨：「99%的人不知道 / 細思極恐 / 刪前速看」',
    'cloud-cliche-breaking-1': '偽突發鉤子：「剛剛突發 / 天塌了 / BREAKING 🚨」流量貼',
    'cloud-cliche-guru-1': '焦慮割韭菜：「認知變現 / 打破資訊差 / 搞錢思維」成功學',
    'cloud-cliche-aislop-cn-1': '洗稿乾貨黨：「熬夜整理 / 保姆級教學 / 強烈建議收藏」',
    'cloud-cliche-emotion-1': '情緒口水貼：「家人們誰懂啊 / 集美們避雷 / 真的會謝」',
    'cloud-cliche-aislop-en-1': '英文水貼：「Hot take / Unpopular opinion / Illegal to know」',
    'cloud-cliche-ai-reply-1': '留言區水軍：AI 提示詞穿幫與主頁導流套話',
    'cloud-crypto-trading-1': '幣圈看盤：炒幣黑話、永續合約與行情喊單',
    'cloud-crypto-meme-1': '幣圈土狗：Meme 衝狗、pump.fun 與合約地址洗版',
    'cloud-crypto-airdrop-1': '幣圈擼毛：空投交互教學、測試網領水與防女巫',
    'cloud-scam-crypto-1': '幣圈詐騙：假空投領幣與「百倍幣 / 勝率90%」帶單盤',
    'cloud-scam-rebate-1': '幣圈拉新：交易所高額手續費返傭與邀請碼洗版',
    'cloud-follow-cn-1': '互追增粉：「誠信互關 / 有粉必回 / 藍標互助」漲粉黨',
    'cloud-follow-intl-1': '海外互追：「F4F / Follow Back / 相互フォロー」互粉黨',
    'cloud-nsfw-bio-1': '色情導流：OnlyFans / Fansly 等成人訂閱平台連結',
    'cloud-nsfw-bio-2': '色情導流：「置頂有福利 / 同城可約 / 吃瓜合集」擦邊話術',
    'cloud-scam-support-1': '釣魚客服：留言區假冒錢包或平台官方工單',
    'cloud-scam-trojan-1': '木馬釣魚：假冒電報「中文漢化包」與破解軟體毒鏈',
    'cloud-spam-tg-1': '私域導流：簡介掛私密 Telegram 群組連結小號',
    'cloud-scam-whatsapp-1': '殺豬盤導流：WhatsApp / LINE 私訊跳轉連結',
    'cloud-gambling-cn-1': '網路博彩：「註冊送彩金 / 哈希競猜 / AG真人」賭博引流',
    'cloud-blackmarket-1': '黑灰產交易：USDT 跑分洗錢、接碼與批發賣號',
    'cloud-follow-ja-1': '日文互追：「相互フォロー / フォロバ100」互粉漲粉黨',
    'cloud-scam-ja-1': '日文撒錢/副業詐騙：現金配布、日結兼職與 LINE 導流',
    'cloud-nsfw-ja-1': '日文色情導流：「裏垢女子」與置頂成人影片外鏈誘餌',
    'cloud-follow-ko-1': '韓文互追：「선팔맞팔 / 맞팔환영」互粉互讚洗量',
    'cloud-scam-ko-1': '韓文帶單/博彩詐騙：免費帶單房、註冊送彩金與私彩推廣',
    'cloud-nsfw-ko-1': '韓文色情導流：援交廣告與主頁成人影片外鏈',
    'cloud-follow-es-1': '西語互追：「Sígueme y te sigo / Follow x Follow」互粉黨',
    'cloud-scam-es-1': '西語暴利/帶單詐騙：保證收益、VIP 訊號與留言私訊引流',
    'cloud-nsfw-es-1': '西語色情導流：「Página azul」、私訊賣圖包與簡介成人外鏈',
    'cloud-follow-pt-1': '葡語互追：「Sigo de volta / SDV 100%」互粉洗粉黨',
    'cloud-scam-pt-1': '葡語詐騙/博彩：Pix 秒到帳誘餌、賭場爆分時段與 VIP 訊號群',
    'cloud-nsfw-pt-1': '葡語色情導流：簡介 18+ 專屬外鏈、Privacy 與私訊賣包',
    'cloud-follow-fr-1': '法語互追：「Je rends les follows / Abonne-toi je rends」互粉黨',
    'cloud-scam-fr-1': '法語暴利/帶單詐騙：保證獲利、VIP 交易訊號與留言私訊導流',
    'cloud-nsfw-fr-1': '法語色情導流：MYM/OnlyFans 簡介導流與私訊成人媒體誘餌',
    'cloud-follow-de-1': '德語互追：「Ich folge zurück / Gegenseitig folgen」互粉黨',
    'cloud-scam-de-1': '德語詐騙/訊號群：保證報酬、快速賺錢與 VIP Telegram 訊號群',
    'cloud-nsfw-de-1': '德語色情導流：簡介專屬成人外鏈與 BestFans/私訊導流',
    'cloud-follow-ru-1': '俄語互追：「Взаимная подписка」互粉與 100% 回追洗粉黨',
    'cloud-scam-ru-1': '俄語詐騙/博彩：代操翻倍、保證收益、假球內幕與賭場彩金',
    'cloud-nsfw-ru-1': '俄語色情導流：「完整版見簡介」、私密頻道與私訊成人誘餌',
  },
  ja: {
    'cloud-cliche-trivia-1': '定型ネタ：「豆知識・トリビア」系インプレ稼ぎ投稿',
    'cloud-cliche-hottake-1': '炎上釣り：「暴論ですが／怒られる覚悟で言う」煽り投稿',
    'cloud-cliche-clickbait-1': '煽りタイトル：「99%が知らない／消される前に保存」系',
    'cloud-cliche-breaking-1': '偽速報フック：「BREAKING 🚨／緊急速報」インプレ稼ぎ',
    'cloud-cliche-guru-1': '情報商材・自己啓発：「情報格差／マネタイズ思考」系',
    'cloud-cliche-aislop-cn-1': 'まとめ量産：「徹夜で整理／保存必須の完全ガイド」系',
    'cloud-cliche-emotion-1': '定型感情スラング・中身のない愚痴テンプレート',
    'cloud-cliche-aislop-en-1': '英語定型釣り：「Hot take / Unpopular opinion / Illegal to know」',
    'cloud-cliche-ai-reply-1': 'リプ欄ボット：AIプロンプト露出・固ツイ誘導テンプレ',
    'cloud-crypto-trading-1': '仮想通貨相場：先物清算・クジラ速報・銘柄連呼',
    'cloud-crypto-meme-1': 'ミームコイン：pump.fun・DEXリンク・CAアドレス連投',
    'cloud-crypto-airdrop-1': 'エアドロ稼ぎ：無料テストネット作業・給付金タスク誘導',
    'cloud-scam-crypto-1': '仮想通貨詐欺：偽エアドロ請求・「勝率90%・100倍銘柄」勧誘',
    'cloud-scam-rebate-1': '取引所アフィ：手数料キャッシュバック・招待コード連投',
    'cloud-follow-cn-1': '相互フォロー稼ぎ：中華圏の相互支援・青バッジ伸ばし',
    'cloud-follow-intl-1': '相互フォロー：「相互フォロー / フォロバ100 / F4F」アカウント',
    'cloud-nsfw-bio-1': 'アダルト誘導：OnlyFans / Fansly / Fantia 等の外部リンク',
    'cloud-nsfw-bio-2': 'アダルト釣り：「固ツイに秘密／裏アカ福利」系スパム',
    'cloud-scam-support-1': '偽サポート詐欺：ウォレット・取引所を装う返信フォーム誘導',
    'cloud-scam-trojan-1': 'マルウェア誘導：偽Telegram日本語/中国語化パック・海賊版リンク',
    'cloud-spam-tg-1': '外部誘導：プロフィールやURLの非公開Telegram招待リンク',
    'cloud-scam-whatsapp-1': 'ロマンス・投資詐欺：WhatsApp / LINE 直通チャットリンク',
    'cloud-gambling-cn-1': 'オンラインカジノ：登録ボーナス・賭博サイト誘導',
    'cloud-blackmarket-1': '闇取引：USDTマネロン・SMS認証代行・アカウント売買',
    'cloud-follow-ja-1': '日本語相互フォロー：「相互フォロー / フォロバ100」稼ぎ投稿',
    'cloud-scam-ja-1': '日本語配布・副業詐欺：お金配り・即日即金・LINE誘導スパム',
    'cloud-nsfw-ja-1': '日本語アダルト誘導：「裏垢女子」・固定ポスト動画釣りリンク',
    'cloud-follow-ko-1': '韓国語相互フォロー：「선팔맞팔 / 맞팔환영」フォロワー稼ぎ',
    'cloud-scam-ko-1': '韓国語投資・賭博詐欺：無料シグナル部屋・登録ボーナス勧誘',
    'cloud-nsfw-ko-1': '韓国語アダルト誘導：出会い系宣伝・プロフィール動画リンク',
    'cloud-follow-es-1': 'スペイン語相互フォロー：「Sígueme y te sigo / Follow x Follow」',
    'cloud-scam-es-1': 'スペイン語詐欺・誘導：確実な利益・VIPシグナル・返信DM釣り',
    'cloud-nsfw-es-1': 'スペイン語アダルト誘導：「Página azul」・有料パック・プロフ誘導',
    'cloud-follow-pt-1': 'ポルトガル語相互フォロー：「Sigo de volta / SDV 100%」スパム',
    'cloud-scam-pt-1': 'ポルトガル語詐欺・賭博：Pix即金釣り・カジノ攻略時間・VIP配信',
    'cloud-nsfw-pt-1': 'ポルトガル語アダルト誘導：プロフ18+限定リンク・Privacy・DM販売',
    'cloud-follow-fr-1': 'フランス語相互フォロー：「Je rends les follows / Abonne-toi je rends」',
    'cloud-scam-fr-1': 'フランス語詐欺・誘導：利益保証・VIPトレード配信・返信DM誘導',
    'cloud-nsfw-fr-1': 'フランス語アダルト誘導：MYM/OnlyFansプロフ誘導・DM成人コンテンツ',
    'cloud-follow-de-1': 'ドイツ語相互フォロー：「Ich folge zurück / Gegenseitig folgen」',
    'cloud-scam-de-1': 'ドイツ語詐欺・配信グループ：高利回り保証・簡単収入・VIP Telegram勧誘',
    'cloud-nsfw-de-1': 'ドイツ語アダルト誘導：プロフ限定リンク・BestFans/DM成人釣り',
    'cloud-follow-ru-1': 'ロシア語相互フォロー：「Взаимная подписка」100%フォロバ稼ぎ',
    'cloud-scam-ru-1': 'ロシア語詐欺・賭博：口座運用・収益保証・八百長予想・カジノ特典',
    'cloud-nsfw-ru-1': 'ロシア語アダルト誘導：プロフ限定フル動画・非公開ch・DM成人誘導',
  },
  ko: {
    'cloud-cliche-trivia-1': '상투적 낚시: "잡학상식 / 몰랐던 사실" 조회수 파밍 글',
    'cloud-cliche-hottake-1': '어그로 유도: "폭론 / 욕먹을 각오로 말함" 감정 유발 글',
    'cloud-cliche-clickbait-1': '클릭베이트: "99%가 모르는 / 삭제되기 전에 저장" 자극성 글',
    'cloud-cliche-breaking-1': '가짜 속보: "BREAKING 🚨 / 긴급 속보" 노출수 파밍',
    'cloud-cliche-guru-1': '성공학 팔이: "정보 격차 / 부의 추월차선" 불안 마케팅',
    'cloud-cliche-aislop-cn-1': '짜깁기 정보글: "밤새 정리 / 무조건 저장해야 할 가이드"',
    'cloud-cliche-emotion-1': '유행어 도배 및 과장된 감정 호소형 스팸 글',
    'cloud-cliche-aislop-en-1': '영어권 낚시글: "Hot take / Unpopular opinion / Illegal to know"',
    'cloud-cliche-ai-reply-1': '댓글 봇: AI 프롬프트 노출 및 메인트윗 유도 댓글',
    'cloud-crypto-trading-1': '코인 시황: 선물 청산·고래 알림·티커 도배',
    'cloud-crypto-meme-1': '밈코인 선동: pump.fun·DEX 링크·컨트랙트 주소(CA:) 도배',
    'cloud-crypto-airdrop-1': '에어드랍 폐지줍기: 무료 테스트넷·다계정 작업 가이드',
    'cloud-scam-crypto-1': '코인 사기: 가짜 에어드랍 클레임 및 "승률 90% 리딩방" 유도',
    'cloud-scam-rebate-1': '거래소 레퍼럴: 수수료 페이백·초대코드 도배',
    'cloud-follow-cn-1': '맞팔 품앗이: 중화권 맞팔·블루체크 상호 지원 계정',
    'cloud-follow-intl-1': '글로벌 맞팔: "선팔맞팔 / 맞팔해요 / F4F / Follow Back"',
    'cloud-nsfw-bio-1': '성인 플랫폼 유도: OnlyFans / Fansly 등 구독 링크',
    'cloud-nsfw-bio-2': '성인 낚시: "메인트윗 확인 / 조건만남"류 유인 문구',
    'cloud-scam-support-1': '사칭 고객센터: 지갑·거래소 공식 지원팀 사칭 피싱 답글',
    'cloud-scam-trojan-1': '악성코드 링크: 가짜 텔레그램 언어팩 및 크랙 설치 파일',
    'cloud-spam-tg-1': '비공개방 유도: 프로필/링크의 비공개 텔레그램 초대 주소',
    'cloud-scam-whatsapp-1': '피싱 메신저 유도: WhatsApp / LINE 1:1 채팅 링크',
    'cloud-gambling-cn-1': '불법 도박: 가입 꽁머니·카지노·해시 배팅 홍보',
    'cloud-blackmarket-1': '불법 거래: USDT 자금세탁·대포계정·계정 대량 판매',
    'cloud-follow-ja-1': '일본어 맞팔 품앗이: "相互フォロー / フォロバ100" 팔로워 늘리기',
    'cloud-scam-ja-1': '일본어 현금 배포·부업 사기: 현금 살포 미끼 및 LINE 유도',
    'cloud-nsfw-ja-1': '일본어 성인 유도: "裏垢女子" 및 고정 트윗 성인 영상 링크',
    'cloud-follow-ko-1': '한국어 맞팔 품앗이: "선팔맞팔 / 맞팔환영 / 좋아요 반사" 도배',
    'cloud-scam-ko-1': '한국어 리딩방·도박 스팸: 무료 리딩방, 가입 꽁머니 및 토토 홍보',
    'cloud-nsfw-ko-1': '한국어 성인 유도: 조건만남·출장 광고 및 프로필 성인 영상 링크',
    'cloud-follow-es-1': '스페인어 맞팔 품앗이: "Sígueme y te sigo / Follow x Follow" 스팸',
    'cloud-scam-es-1': '스페인어 투자 사기: 수익 보장, VIP 시그널 및 댓글 DM 유도',
    'cloud-nsfw-es-1': '스페인어 성인 유도: "Página azul", 유료 팩 및 프로필 19금 링크',
    'cloud-follow-pt-1': '포르투갈어 맞팔 품앗이: "Sigo de volta / SDV 100%" 스팸',
    'cloud-scam-pt-1': '포르투갈어 사기·도박: Pix 즉시 지급 미끼, 카지노 시간대 및 VIP 방',
    'cloud-nsfw-pt-1': '포르투갈어 성인 유도: 프로필 18+ 링크, Privacy 및 DM 팩 판매',
    'cloud-follow-fr-1': '프랑스어 맞팔 품앗이: "Je rends les follows / Abonne-toi je rends"',
    'cloud-scam-fr-1': '프랑스어 사기·유도: 수익 보장, VIP 트레이딩 시그널 및 댓글 DM 유도',
    'cloud-nsfw-fr-1': '프랑스어 성인 유도: MYM/OnlyFans 프로필 링크 및 DM 성인 미끼',
    'cloud-follow-de-1': '독일어 맞팔 품앗이: "Ich folge zurück / Gegenseitig folgen" 스팸',
    'cloud-scam-de-1': '독일어 사기·시그널방: 수익 보장, 빠른 돈벌이 및 VIP 텔레그램 초대',
    'cloud-nsfw-de-1': '독일어 성인 유도: 프로필 독점 링크 및 BestFans/DM 성인 홍보',
    'cloud-follow-ru-1': '러시아어 맞팔 품앗이: "Взаимная подписка" 100% 맞팔 도배',
    'cloud-scam-ru-1': '러시아어 사기·도박: 계좌 불리기, 수익 보장, 승부조작 및 카지노 보너스',
    'cloud-nsfw-ru-1': '러시아어 성인 유도: 프로필 풀영상, 비공개 채널 및 DM 성인 미끼',
  },
  es: {
    'cloud-cliche-trivia-1': 'Cliché viral: Posts de pseudocuriosidades para ganar alcance',
    'cloud-cliche-hottake-1': 'Ragebait: Ganchos polémicos de "opinión impopular"',
    'cloud-cliche-clickbait-1': 'Clickbait: "El 99% no lo sabe / Guárdalo antes de que lo borren"',
    'cloud-cliche-breaking-1': 'Falsa urgencia: "BREAKING 🚨 / Última hora" para impresiones',
    'cloud-cliche-guru-1': 'Humo financiero: "Mentalidad millonaria / Brecha de información"',
    'cloud-cliche-aislop-cn-1': 'Hilos reciclados: "Recopilé toda la noche / Guía definitiva"',
    'cloud-cliche-emotion-1': 'Jerga melodramática repetitiva de granjas de interacción',
    'cloud-cliche-aislop-en-1': 'Clichés en inglés: "Hot take / Unpopular opinion / Illegal to know"',
    'cloud-cliche-ai-reply-1': 'Bots en respuestas: Fugas de prompts IA y "mira mi tweet fijado"',
    'cloud-crypto-trading-1': 'Trading cripto: Liquidaciones de futuros, ballenas y spam de tickers',
    'cloud-crypto-meme-1': 'Memecoins: Enlaces a pump.fun, DEX y direcciones de contrato (CA:)',
    'cloud-crypto-airdrop-1': 'Airdrops: Guías de farming gratuito y testnets repetitivas',
    'cloud-scam-crypto-1': 'Estafa cripto: Reclamos falsos de airdrop y señales "100x seguras"',
    'cloud-scam-rebate-1': 'Referidos cripto: Spam de reembolso de comisiones y códigos',
    'cloud-follow-cn-1': 'Síguenos mutuo (CN): Grupos de apoyo y aumento artificial de seguidores',
    'cloud-follow-intl-1': 'Sigueme y te sigo: "F4F / Follow Back 100% / 相互フォロー"',
    'cloud-nsfw-bio-1': 'Tráfico adulto: Enlaces a OnlyFans, Fansly y sitios webcam',
    'cloud-nsfw-bio-2': 'Cebo NSFW: Frases sugestivas de contenido oculto en el perfil',
    'cloud-scam-support-1': 'Soporte falso: Suplantación de ayuda de wallets/exchanges en respuestas',
    'cloud-scam-trojan-1': 'Malware: Paquetes falsos de idioma para Telegram y apps pirata',
    'cloud-spam-tg-1': 'Embudo privado: Enlaces de invitación a grupos privados de Telegram',
    'cloud-scam-whatsapp-1': 'Estafa por chat: Enlaces directos a WhatsApp y LINE',
    'cloud-gambling-cn-1': 'Apuestas online: Bonos de casino y casas de apuestas ilegales',
    'cloud-blackmarket-1': 'Mercado negro: Lavado USDT, granjas SMS y venta de cuentas',
    'cloud-follow-ja-1': 'Follow mutuo (JA): Granjas de seguimiento "相互フォロー / フォロバ100"',
    'cloud-scam-ja-1': 'Estafas en japonés: Sorteos de efectivo falsos y embudos de LINE',
    'cloud-nsfw-ja-1': 'Tráfico NSFW (JA): Cuentas secretas ("裏垢女子") y enlaces adultos',
    'cloud-follow-ko-1': 'Follow mutuo (KO): Etiquetas de intercambio "선팔맞팔 / 맞팔환영"',
    'cloud-scam-ko-1': 'Estafas y apuestas (KO): Salas de señales VIP, bonos y apuestas',
    'cloud-nsfw-ko-1': 'Tráfico NSFW (KO): Anuncios de acompañantes y videos adultos en perfil',
    'cloud-follow-es-1': 'Follow mutuo (ES): Spam de "Sígueme y te sigo / Follow x Follow"',
    'cloud-scam-es-1': 'Estafas en español: Ganancias garantizadas, señales VIP y "comenta info"',
    'cloud-nsfw-es-1': 'Tráfico NSFW (ES): "Página azul", venta de packs y enlaces +18 en bio',
    'cloud-follow-pt-1': 'Follow mutuo (PT): Spam de "Sigo de volta / SDV 100%"',
    'cloud-scam-pt-1': 'Estafas y apuestas (PT): Cebos de Pix instantáneo, horarios de casino y señales VIP',
    'cloud-nsfw-pt-1': 'Tráfico NSFW (PT): Enlaces +18 en bio, Privacy y packs por DM',
    'cloud-follow-fr-1': 'Follow mutuo (FR): Spam de "Je rends les follows / Abonne-toi je rends"',
    'cloud-scam-fr-1': 'Estafas en francés: Ganancias garantizadas, señales VIP y embudos por DM',
    'cloud-nsfw-fr-1': 'Tráfico NSFW (FR): Enlaces MYM/OnlyFans en bio y cebo adulto por DM',
    'cloud-follow-de-1': 'Follow mutuo (DE): Spam de "Ich folge zurück / Gegenseitig folgen"',
    'cloud-scam-de-1': 'Estafas en alemán: Rentabilidad garantizada, dinero fácil y grupos VIP de Telegram',
    'cloud-nsfw-de-1': 'Tráfico NSFW (DE): Enlaces exclusivos en bio y cebo adulto BestFans/DM',
    'cloud-follow-ru-1': 'Follow mutuo (RU): Spam de seguimiento recíproco ("Взаимная подписка")',
    'cloud-scam-ru-1': 'Estafas y apuestas (RU): Inflado de cuentas, partidos amañados y bonos de casino',
    'cloud-nsfw-ru-1': 'Tráfico NSFW (RU): "Video completo en bio", canales privados y cebo por DM',
  },
  pt: {
    'cloud-cliche-trivia-1': 'Clichê viral: Posts de pseudocuriosidades para farmar alcance',
    'cloud-cliche-hottake-1': 'Ragebait: Ganchos polêmicos para provocar discussão',
    'cloud-cliche-clickbait-1': 'Clickbait: "99% não sabem / Salve antes que apaguem"',
    'cloud-cliche-breaking-1': 'Falso plantão: "BREAKING 🚨 / Urgente" para ganhar impressões',
    'cloud-cliche-guru-1': 'Papo de guru: "Código da riqueza / Monetize sua mente"',
    'cloud-cliche-aislop-cn-1': 'Conteúdo reciclado: "Passei a noite compilando / Salve já"',
    'cloud-cliche-emotion-1': 'Gírias apelativas e posts vazios de fazendas de engajamento',
    'cloud-cliche-aislop-en-1': 'Iscas em inglês: "Hot take / Unpopular opinion / Illegal to know"',
    'cloud-cliche-ai-reply-1': 'Bots de resposta: Vazamento de prompt de IA e "veja meu fixado"',
    'cloud-crypto-trading-1': 'Trading cripto: Liquidações de futuros, baleias e spam de tickers',
    'cloud-crypto-meme-1': 'Memecoins: pump.fun, links DEX e spam de contrato (CA:)',
    'cloud-crypto-airdrop-1': 'Airdrops: Guias repetitivos de farming grátis e testnets',
    'cloud-scam-crypto-1': 'Golpe cripto: Airdrops falsos e salas de sinais "100x garantidos"',
    'cloud-scam-rebate-1': 'Indicação de corretora: Spam de cashback de taxas e convites',
    'cloud-follow-cn-1': 'Troca de seguidores (CN): Grupos mútuos de engajamento artificial',
    'cloud-follow-intl-1': 'Seguir de volta: "F4F / Follow Back 100% / SDV"',
    'cloud-nsfw-bio-1': 'Funil adulto: Links para OnlyFans, Fansly e sites de câmera',
    'cloud-nsfw-bio-2': 'Isca NSFW: Chamadas sensuais para DM ou post fixado',
    'cloud-scam-support-1': 'Falso suporte: Golpistas fingindo atendimento de carteiras/corretoras',
    'cloud-scam-trojan-1': 'Malware: Falsos pacotes de tradução do Telegram e apps crackeados',
    'cloud-spam-tg-1': 'Funil privado: Convites de grupos secretos do Telegram na bio',
    'cloud-scam-whatsapp-1': 'Golpe no privado: Links diretos para WhatsApp e LINE',
    'cloud-gambling-cn-1': 'Apostas e cassino: Bônus de cadastro e plataformas de jogos',
    'cloud-blackmarket-1': 'Mercado clandestino: Lavagem via USDT, SMS virtual e venda de contas',
    'cloud-follow-ja-1': 'Troca de seguidores (JA): Perfis de "相互フォロー / フォロバ100"',
    'cloud-scam-ja-1': 'Golpes em japonês: Sorteios falsos de dinheiro e funis de LINE',
    'cloud-nsfw-ja-1': 'Funil NSFW (JA): Contas secretas ("裏垢女子") e vídeos adultos no fixado',
    'cloud-follow-ko-1': 'Troca de seguidores (KO): Tags de follow mútuo "선팔맞팔 / 맞팔환영"',
    'cloud-scam-ko-1': 'Golpes e apostas (KO): Salas de sinais, bônus grátis e promoções de apostas',
    'cloud-nsfw-ko-1': 'Funil NSFW (KO): Anúncios adultos e links de vídeo no perfil',
    'cloud-follow-es-1': 'Troca de seguidores (ES): Spam de "Sígueme y te sigo / Follow x Follow"',
    'cloud-scam-es-1': 'Golpes em espanhol: Lucro garantido, sinais VIP e isca "comente info"',
    'cloud-nsfw-es-1': 'Funil NSFW (ES): "Página azul", venda de packs e links +18 na bio',
    'cloud-follow-pt-1': 'Troca de seguidores (PT): Spam de "Sigo de volta / SDV 100%"',
    'cloud-scam-pt-1': 'Golpes e apostas (PT): Iscas de Pix na hora, horário pagante e salas VIP',
    'cloud-nsfw-pt-1': 'Funil NSFW (PT): Links +18 na bio, Privacy e venda de packs na DM',
    'cloud-follow-fr-1': 'Troca de seguidores (FR): Spam de "Je rends les follows / Abonne-toi je rends"',
    'cloud-scam-fr-1': 'Golpes em francês: Ganhos garantidos, sinais VIP e funis por DM',
    'cloud-nsfw-fr-1': 'Funil NSFW (FR): Links MYM/OnlyFans na bio e isca adulta na DM',
    'cloud-follow-de-1': 'Troca de seguidores (DE): Spam de "Ich folge zurück / Gegenseitig folgen"',
    'cloud-scam-de-1': 'Golpes em alemão: Retorno garantido, dinheiro rápido e grupos VIP no Telegram',
    'cloud-nsfw-de-1': 'Funil NSFW (DE): Links exclusivos na bio e isca adulta BestFans/DM',
    'cloud-follow-ru-1': 'Troca de seguidores (RU): Spam de follow recíproco ("Взаимная подписка")',
    'cloud-scam-ru-1': 'Golpes e apostas (RU): Alavancagem de conta, jogos combinados e bônus de cassino',
    'cloud-nsfw-ru-1': 'Funil NSFW (RU): "Vídeo completo na bio", canais privados e isca adulta na DM',
  },
  fr: {
    'cloud-cliche-trivia-1': 'Cliché viral : Pseudo-anecdotes pour gonfler la portée',
    'cloud-cliche-hottake-1': 'Ragebait : Accroches polémiques pour provoquer des réactions',
    'cloud-cliche-clickbait-1': 'Clickbait : « 99 % des gens l’ignorent / À voir avant suppression »',
    'cloud-cliche-breaking-1': 'Fausse alerte : « BREAKING 🚨 / Urgent » pour farmer les vues',
    'cloud-cliche-guru-1': 'Discours gourou : « Monétiser son mindset / Secret des riches »',
    'cloud-cliche-aislop-cn-1': 'Fils recyclés : « Compilé toute la nuit / Guide ultime à enregistrer »',
    'cloud-cliche-emotion-1': 'Argot mélodramatique répétitif de fermes d’engagement',
    'cloud-cliche-aislop-en-1': 'Accroches anglaises : « Hot take / Unpopular opinion / Illegal to know »',
    'cloud-cliche-ai-reply-1': 'Bots en réponse : Fuite de prompt IA et renvoi vers le post épinglé',
    'cloud-crypto-trading-1': 'Trading crypto : Liquidations perpétuelles, baleines et spam de tickers',
    'cloud-crypto-meme-1': 'Memecoins : Liens pump.fun, DEX et adresses de contrat (CA:)',
    'cloud-crypto-airdrop-1': 'Airdrops : Guides de farming gratuit et tâches testnet en série',
    'cloud-scam-crypto-1': 'Arnaque crypto : Faux claims d’airdrop et signaux « 100x garantis »',
    'cloud-scam-rebate-1': 'Parrainage crypto : Spam de réduction de frais et codes invités',
    'cloud-follow-cn-1': 'Entraide abonnés (CN) : Groupes d’échange de suivis et likes',
    'cloud-follow-intl-1': 'Follow-back : « F4F / Follow Back 100% / 相互フォロー »',
    'cloud-nsfw-bio-1': 'Redirection adulte : Liens OnlyFans, Fansly et sites de cam',
    'cloud-nsfw-bio-2': 'Appât NSFW : Incitations suggestives vers les MP ou le post épinglé',
    'cloud-scam-support-1': 'Faux support : Usurpation du support wallet/exchange en réponse',
    'cloud-scam-trojan-1': 'Malware : Faux packs de langue Telegram et logiciels piratés',
    'cloud-spam-tg-1': 'Canal privé : Liens d’invitation Telegram privés en bio/URL',
    'cloud-scam-whatsapp-1': 'Arnaque messagerie : Liens directs vers WhatsApp et LINE',
    'cloud-gambling-cn-1': 'Jeux d’argent : Bonus de casino en ligne et paris illégaux',
    'cloud-blackmarket-1': 'Marché noir : Blanchiment USDT, fermes SMS et vente de comptes',
    'cloud-follow-ja-1': 'Follow-back (JA) : Échange d’abonnés « 相互フォロー / フォロバ100 »',
    'cloud-scam-ja-1': 'Arnaques (JA) : Faux dons d’argent, petits boulots et redirections LINE',
    'cloud-nsfw-ja-1': 'Appât NSFW (JA) : Comptes secrets (« 裏垢女子 ») et liens vidéo adultes',
    'cloud-follow-ko-1': 'Follow-back (KO) : Tags d’échange d’abonnements « 선팔맞팔 / 맞팔환영 »',
    'cloud-scam-ko-1': 'Arnaques & paris (KO) : Groupes de signaux, bonus gratuits et paris',
    'cloud-nsfw-ko-1': 'Appât NSFW (KO) : Annonces d’escortes et liens vidéo adultes en bio',
    'cloud-follow-es-1': 'Follow-back (ES) : Spam « Sígueme y te sigo / Follow x Follow »',
    'cloud-scam-es-1': 'Arnaques (ES) : Gains garantis, signaux VIP et appâts « commente info »',
    'cloud-nsfw-es-1': 'Appât NSFW (ES) : « Página azul », packs payants et liens +18 en bio',
    'cloud-follow-pt-1': 'Follow-back (PT) : Spam « Sigo de volta / SDV 100% »',
    'cloud-scam-pt-1': 'Arnaques & paris (PT) : Appâts Pix instantané, horaires casino et signaux VIP',
    'cloud-nsfw-pt-1': 'Appât NSFW (PT) : Liens +18 en bio, Privacy et packs par MP',
    'cloud-follow-fr-1': 'Follow-back (FR) : Spam « Je rends les follows / Abonne-toi je rends »',
    'cloud-scam-fr-1': 'Arnaques (FR) : Gains garantis, signaux trading VIP et appâts vers les MP',
    'cloud-nsfw-fr-1': 'Appât NSFW (FR) : Liens MYM/OnlyFans en bio et médias privés en MP',
    'cloud-follow-de-1': 'Follow-back (DE) : Spam « Ich folge zurück / Gegenseitig folgen »',
    'cloud-scam-de-1': 'Arnaques (DE) : Rendements garantis, argent facile et groupes Telegram VIP',
    'cloud-nsfw-de-1': 'Appât NSFW (DE) : Contenus exclusifs en bio et appâts BestFans/MP',
    'cloud-follow-ru-1': 'Follow-back (RU) : Spam d’abonnements réciproques (« Взаимная подписка »)',
    'cloud-scam-ru-1': 'Arnaques & paris (RU) : Gonflage de compte, matchs truqués et bonus casino',
    'cloud-nsfw-ru-1': 'Appât NSFW (RU) : « Vidéo complète en bio », canaux privés et médias en MP',
  },
  de: {
    'cloud-cliche-trivia-1': 'Reichweiten-Klischee: Pseudo-Fakten-Posts („Unnützes Wissen“)',
    'cloud-cliche-hottake-1': 'Ragebait: Provokante „Unpopuläre Wahrheit“-Aufhänger',
    'cloud-cliche-clickbait-1': 'Clickbait: „99 % wissen das nicht / Speichern bevor gelöscht“',
    'cloud-cliche-breaking-1': 'Fake-Eilmeldung: „BREAKING 🚨“ zum Impression-Farming',
    'cloud-cliche-guru-1': 'Finanz-Guru-Phrasen: „Wissensvorsprung / Wohlstands-Mindset“',
    'cloud-cliche-aislop-cn-1': 'Content-Farm: „Die ganze Nacht zusammengestellt / Pflicht-Lesezeichen“',
    'cloud-cliche-emotion-1': 'Schablonenhafte Drama-Posts zur Interaktionssteigerung',
    'cloud-cliche-aislop-en-1': 'Englischer Bait: „Hot take / Unpopular opinion / Illegal to know“',
    'cloud-cliche-ai-reply-1': 'Antwort-Bots: KI-Prompt-Pannen & „Siehe angehefteten Post“',
    'cloud-crypto-trading-1': 'Krypto-Trading: Futures-Liquidationen, Whale-Alerts & Ticker-Spam',
    'cloud-crypto-meme-1': 'Memecoins: pump.fun, DEX-Links & Contract-Adressen (CA:)',
    'cloud-crypto-airdrop-1': 'Airdrop-Farming: Kostenlose Testnet-Guides & Sybil-Farming',
    'cloud-scam-crypto-1': 'Krypto-Betrug: Falsche Airdrop-Claims & „100x Signal-Gruppen“',
    'cloud-scam-rebate-1': 'Börsen-Referrals: Gebühren-Rabatt & Einladungscode-Spam',
    'cloud-follow-cn-1': 'Follow-Gruppen (CN): Gegenseitige Follower- & Engagement-Ringe',
    'cloud-follow-intl-1': 'Follow-for-Follow: „F4F / Follow Back 100% / 相互フォロー“',
    'cloud-nsfw-bio-1': 'Adult-Links: OnlyFans, Fansly & Cam-Plattformen',
    'cloud-nsfw-bio-2': 'NSFW-Köder: Anzügliche Verweise auf DM oder angepinnten Post',
    'cloud-scam-support-1': 'Phishing-Support: Gefälschte Wallet-/Börsen-Tickets in Antworten',
    'cloud-scam-trojan-1': 'Malware-Fallen: Gefälschte Telegram-Sprachpakete & Cracks',
    'cloud-spam-tg-1': 'Private Gruppen: Geheime Telegram-Einladungslinks in der Bio',
    'cloud-scam-whatsapp-1': 'Chat-Betrug: Direkte Weiterleitungslinks zu WhatsApp & LINE',
    'cloud-gambling-cn-1': 'Online-Glücksspiel: Casino-Startguthaben & Wett-Spam',
    'cloud-blackmarket-1': 'Schwarzmarkt: USDT-Geldwäsche, SMS-Dienste & Kontenhandel',
    'cloud-follow-ja-1': 'Follow-Gruppen (JA): Gegenseitiges Folgen („相互フォロー / フォロバ100“)',
    'cloud-scam-ja-1': 'Betrug (JA): Fake-Geldgeschenke, Nebenjob-Fallen & LINE-Weiterleitungen',
    'cloud-nsfw-ja-1': 'NSFW-Köder (JA): Geheime Konten („裏垢女子“) & angepinnte Adult-Videos',
    'cloud-follow-ko-1': 'Follow-Gruppen (KO): Follow-for-Follow-Tags („선팔맞팔 / 맞팔환영“)',
    'cloud-scam-ko-1': 'Betrug & Wetten (KO): Kostenlose Signal-Räume, Bonus- & Wett-Spam',
    'cloud-nsfw-ko-1': 'NSFW-Köder (KO): Escort-Werbung & Profil-Links zu Adult-Videos',
    'cloud-follow-es-1': 'Follow-Gruppen (ES): „Sígueme y te sigo / Follow x Follow“-Spam',
    'cloud-scam-es-1': 'Betrug (ES): Garantierte Gewinne, VIP-Signale & „Kommentiere Info“-Köder',
    'cloud-nsfw-es-1': 'NSFW-Köder (ES): „Página azul“, bezahlte Packs & +18-Bio-Links',
    'cloud-follow-pt-1': 'Follow-Gruppen (PT): „Sigo de volta / SDV 100%“-Spam',
    'cloud-scam-pt-1': 'Betrug & Wetten (PT): Sofort-Pix-Köder, Casino-Zeiten & VIP-Signale',
    'cloud-nsfw-pt-1': 'NSFW-Köder (PT): Exklusive +18-Bio-Links, Privacy & DM-Pack-Werbung',
    'cloud-follow-fr-1': 'Follow-Gruppen (FR): „Je rends les follows / Abonne-toi je rends“-Spam',
    'cloud-scam-fr-1': 'Betrug (FR): Garantierte Gewinne, VIP-Trading-Signale & Kommentar-DM-Köder',
    'cloud-nsfw-fr-1': 'NSFW-Köder (FR): MYM/OnlyFans-Bio-Hinweise & private Medien per DM',
    'cloud-follow-de-1': 'Follow-Gruppen (DE): „Ich folge zurück / Gegenseitig folgen“-Spam',
    'cloud-scam-de-1': 'Betrug (DE): Garantierte Rendite, schnelles Geld & VIP-Telegram-Gruppen',
    'cloud-nsfw-de-1': 'NSFW-Köder (DE): Exklusive Bio-Links & BestFans/DM-Adult-Werbung',
    'cloud-follow-ru-1': 'Follow-Gruppen (RU): Gegenseitiges Folgen („Взаимная подписка“)',
    'cloud-scam-ru-1': 'Betrug & Wetten (RU): Konto-Aufstockung, manipulierte Spiele & Casino-Boni',
    'cloud-nsfw-ru-1': 'NSFW-Köder (RU): „Vollversion in der Bio“, Privatkanäle & DM-Köder',
  },
  ru: {
    'cloud-cliche-trivia-1': 'Клише-посты: Псевдофакты «Мало кто знает» ради охватов',
    'cloud-cliche-hottake-1': 'Рейджбейт: Провокационные заходы «Непопулярное мнение»',
    'cloud-cliche-clickbait-1': 'Кликбейт: «99% людей не знают / Сохрани пока не удалили»',
    'cloud-cliche-breaking-1': 'Фейк-срочность: «BREAKING 🚨 / Молния» для фарма показов',
    'cloud-cliche-guru-1': 'Инфоцыганство: «Монетизация мышления / Денежный код»',
    'cloud-cliche-aislop-cn-1': 'Переписанные подборки: «Собирал всю ночь / Обязательно в закладки»',
    'cloud-cliche-emotion-1': 'Шаблонные эмоциональные вбросы для накрутки комментариев',
    'cloud-cliche-aislop-en-1': 'Англоязычный байт: «Hot take / Unpopular opinion / Illegal to know»',
    'cloud-cliche-ai-reply-1': 'ИИ-боты в ответах: Утечки промптов и «смотри закреп в профиле»',
    'cloud-crypto-trading-1': 'Криптотрейдинг: Фьючерсы, ликвидации, киты и спам тикерами',
    'cloud-crypto-meme-1': 'Мемкоины: pump.fun, DEX-ссылки и спам адресами контрактов (CA:)',
    'cloud-crypto-airdrop-1': 'Аирдроп-фарминг: Бесплатные тестнеты и анти-сибил гайды',
    'cloud-scam-crypto-1': 'Криптоскам: Фейковые раздачи токенов и сигналы «100x без риска»',
    'cloud-scam-rebate-1': 'Рефералки бирж: Спам возвратом комиссий и инвайт-кодами',
    'cloud-follow-cn-1': 'Взаимные подписки (CN): Группы накрутки подписчиков и лайков',
    'cloud-follow-intl-1': 'Взаимный фолловинг: «F4F / Follow Back 100% / 相互フォロー»',
    'cloud-nsfw-bio-1': '18+ трафик: Ссылки на OnlyFans, Fansly и вебкам-сайты',
    'cloud-nsfw-bio-2': '18+ байт: Намёки на приватный контент в закрепе или ЛС',
    'cloud-scam-support-1': 'Фейк-поддержка: Поддельные тикеты кошельков и бирж в ответах',
    'cloud-scam-trojan-1': 'Трояны: Поддельные русификаторы/языковые пакеты Telegram и кряки',
    'cloud-spam-tg-1': 'Закрытые чаты: Приватные инвайт-ссылки Telegram в био',
    'cloud-scam-whatsapp-1': 'Скам-воронки: Прямые ссылки на чаты WhatsApp и LINE',
    'cloud-gambling-cn-1': 'Онлайн-казино: Бонусы за регистрацию и крипто-ставки',
    'cloud-blackmarket-1': 'Теневой рынок: Отмыв USDT, приём SMS и оптовая продажа аккаунтов',
    'cloud-follow-ja-1': 'Взаимные подписки (JA): Накрутка фолловеров («相互フォロー / フォロバ100»)',
    'cloud-scam-ja-1': 'Скам (JA): Фейковые раздачи денег, подработки и воронки в LINE',
    'cloud-nsfw-ja-1': '18+ байт (JA): Тайные аккаунты («裏垢女子») и ссылки на видео в закрепе',
    'cloud-follow-ko-1': 'Взаимные подписки (KO): Теги взаимофолловинга («선팔맞팔 / 맞팔환영»)',
    'cloud-scam-ko-1': 'Скам и ставки (KO): Бесплатные сигнал-комнаты, бонусы и тотализаторы',
    'cloud-nsfw-ko-1': '18+ байт (KO): Объявления эскорта и ссылки на 18+ видео в профиле',
    'cloud-follow-es-1': 'Взаимные подписки (ES): Спам «Sígueme y te sigo / Follow x Follow»',
    'cloud-scam-es-1': 'Скам (ES): Гарантированная прибыль, VIP-сигналы и байт «пиши info»',
    'cloud-nsfw-es-1': '18+ байт (ES): «Página azul», продажа паков и 18+ ссылки в био',
    'cloud-follow-pt-1': 'Взаимные подписки (PT): Спам «Sigo de volta / SDV 100%»',
    'cloud-scam-pt-1': 'Скам и ставки (PT): Мгновенный Pix, «часы выплат» казино и VIP-сигналы',
    'cloud-nsfw-pt-1': '18+ байт (PT): Ссылки 18+ в био, Privacy и продажа паков в ЛС',
    'cloud-follow-fr-1': 'Взаимные подписки (FR): Спам «Je rends les follows / Abonne-toi je rends»',
    'cloud-scam-fr-1': 'Скам (FR): Гарантированный доход, VIP-сигналы трейдинга и перевод в ЛС',
    'cloud-nsfw-fr-1': '18+ байт (FR): Указатели на MYM/OnlyFans в био и приватные медиа в ЛС',
    'cloud-follow-de-1': 'Взаимные подписки (DE): Спам «Ich folge zurück / Gegenseitig folgen»',
    'cloud-scam-de-1': 'Скам (DE): Гарантированная доходность, лёгкие деньги и VIP-группы в Telegram',
    'cloud-nsfw-de-1': '18+ байт (DE): Эксклюзивные ссылки в био и 18+ байт BestFans/ЛС',
    'cloud-follow-ru-1': 'Взаимные подписки (RU): «Взаимная подписка» и 100% взаимный фолловинг',
    'cloud-scam-ru-1': 'Скам и ставки (RU): Раскрутка счёта, гарантия дохода, договорняки и казино',
    'cloud-nsfw-ru-1': '18+ байт (RU): «Фулл в био», приватные каналы и интим-контент в ЛС',
  },
};

export function hasLocalizedCloudKeywordNote(
  id: string,
  locale: SupportedLocale
): boolean {
  if (!Object.prototype.hasOwnProperty.call(CLOUD_KEYWORD_NOTES, locale)) {
    return false;
  }
  const dict = CLOUD_KEYWORD_NOTES[locale];
  return Boolean(
    dict &&
      Object.prototype.hasOwnProperty.call(dict, id) &&
      typeof dict[id] === 'string' &&
      dict[id].trim().length > 0
  );
}

export function getCloudKeywordNote(
  item: KeywordRuleItem,
  locale: SupportedLocale
): string {
  const dict = Object.prototype.hasOwnProperty.call(CLOUD_KEYWORD_NOTES, locale)
    ? CLOUD_KEYWORD_NOTES[locale]
    : CLOUD_KEYWORD_NOTES.en;
  if (dict && Object.prototype.hasOwnProperty.call(dict, item.id)) {
    return dict[item.id];
  }
  if (Object.prototype.hasOwnProperty.call(CLOUD_KEYWORD_NOTES.en, item.id)) {
    return CLOUD_KEYWORD_NOTES.en[item.id];
  }
  return item.note ?? item.pattern;
}

export interface EngineMessages {
  scopes: Record<KeywordMatchScope, string>;
  promotedAdReason: string;
  promotedAdBadge: string;
  localBlockBadge: (tagLabel?: string) => string;
  localBlockReason: (tagLabel?: string) => string;
  crowdBadge: (count: number, tagLabel?: string) => string;
  crowdReason: (count: number, tagLabel?: string) => string;
  highFreqDailyBadge: (rate: number) => string;
  highFreqDailyReason: (rate: number, max: number) => string;
  highFreqWindowReason: (hours: number, count: number) => string;
  highFreqTopLevelReplyReason: (count: number, max: number) => string;
  youngAccountBadge: (days: number) => string;
  youngAccountReason: (days: number) => string;
  followRatioBadge: (following: number, followers: number) => string;
  followRatioReason: (following: number, followers: number) => string;
  defaultAvatarReplyReason: string;
  keywordReason: (scopeLabel: string, pattern: string) => string;
  cloudKeywordReason: (scopeLabel: string, label: string) => string;
  engagementGiveawayReason: string;
  engagementFollowReason: string;
  impersonationReason: (screenName: string) => string;
  replyBioLinkReason: string;
  replyCreatorBioWaterReason: string;
  replyPureMediaReason: string;
  replyEmojiReason: string;
  replyShortReason: string;
  hashtagSpamReason: (count: number) => string;
  cashtagSpamReason: (count: number) => string;
  langAllowReason: (langLabel: string) => string;
  langBlockReason: (langLabel: string) => string;
  grokShortMentionReason: string;
  grokHiddenReplyReason: string;
  replyDuplicateReason: string;
  replyBlueMediaReason: string;
  replyBlueWaterReason: string;
  replyBlueHighRateReason: (rate: number) => string;
  replyBlueStrictReason: string;
  domainFilterReason: (scopeLabel: string, domain: string) => string;
  rulePackKeywordReason: (
    packName: string,
    scopeLabel: string,
    pattern: string
  ) => string;
  rulePackDomainReason: (
    packName: string,
    scopeLabel: string,
    domain: string
  ) => string;
  rulePackAccountReason: (packName: string) => string;
  evidence: {
    matchedReason: string;
    matchedUid: string;
    matchedScope: string;
    crowdCount: string;
    effectiveThreshold: string;
    highFollowerProtect: string;
    highFollowerEnabled: string;
    highFollowerNotTriggered: string;
    dailyRate: string;
    dailyMax: string;
    totalTweets: string;
    windowHours: string;
    windowSeen: string;
    windowMax: string;
    topLevelReplies: string;
    topLevelLimit: string;
    focalAuthor: string;
    authorFollowers: string;
    followers: string;
    bioLinkThreshold: string;
    blueFollowersThreshold: string;
    weightedLength: string;
    minThreshold: string;
    maxThreshold: string;
    duplicateCount: string;
    matchedDomain: string;
    matchedHost: string;
    rulePack: string;
  };
}

const ENGINE_MESSAGES: Record<SupportedLocale, EngineMessages> = {
  en: {
    scopes: { text: 'Post', bio: 'Bio', name: 'Name', url: 'URL' },
    promotedAdReason: 'Promoted ad',
    promotedAdBadge: 'Promoted ad',
    localBlockBadge: (t) => `Locally blocked${t ? ` [${t}]` : ''}`,
    localBlockReason: (t) => `Local blocklist${t ? ` (${t})` : ''}`,
    crowdBadge: (c, t) => `Community reports: ${c}${t ? ` · ${t}` : ''}`,
    crowdReason: (c, t) => `Community reports: ${c}${t ? ` [${t}]` : ''}`,
    highFreqDailyBadge: (r) => `${r} posts/day avg`,
    highFreqDailyReason: (r, max) => `High frequency: ${r} posts/day (>${max})`,
    highFreqWindowReason: (h, c) => `Burst posting: ${c} posts in ${h}h`,
    highFreqTopLevelReplyReason: (count, max) =>
      `Thread reply flooding: ${count} top-level replies (>${max})`,
    youngAccountBadge: (d) => `New account (${d}d)`,
    youngAccountReason: (d) => `New account: registered ${d}d ago`,
    followRatioBadge: (fg, fl) => `Skewed ratio (${fg} following / ${fl} followers)`,
    followRatioReason: (fg, fl) => `Skewed follow ratio (${fg} following / ${fl} followers)`,
    defaultAvatarReplyReason: 'Low-follower reply with default avatar',
    keywordReason: (s, p) => `${s} matched keyword "${p}"`,
    cloudKeywordReason: (s, l) => `${s} matched public pack (${l})`,
    engagementGiveawayReason: 'Comment-to-DM / giveaway engagement bait',
    engagementFollowReason: 'Follow-for-follow engagement farming',
    impersonationReason: (sn) => `Suspected impersonator of @${sn}`,
    replyBioLinkReason: 'Low-follower bio-link funnel in replies',
    replyCreatorBioWaterReason:
      'Creator bio link paired with ultra-short filler reply',
    replyPureMediaReason: 'Textless media-only reply spam',
    replyEmojiReason: 'Emoji/symbol-only reply spam',
    replyShortReason: 'Ultra-short / boilerplate reply spam',
    hashtagSpamReason: (c) => `Hashtag stuffing: ${c} #Hashtags`,
    cashtagSpamReason: (c) => `Ticker spam: ${c} $Cashtags`,
    langAllowReason: (l) => `Non-preferred language (${l})`,
    langBlockReason: (l) => `Blocked language (${l})`,
    grokShortMentionReason: 'Short @grok summon reply',
    grokHiddenReplyReason: 'Hidden @grok reply',
    replyDuplicateReason: 'Duplicate copy-paste reply in thread',
    replyBlueMediaReason:
      'Low-follower Blue-verified textless media reply farming',
    replyBlueWaterReason:
      'Low-follower Blue-verified short filler reply farming',
    replyBlueHighRateReason: (r) =>
      `Low-follower Blue-verified chronic reply spammer (${r}/day)`,
    replyBlueStrictReason:
      'Unfollowed low-follower Blue-verified top-level reply',
    domainFilterReason: (s, d) => `${s} matched blocked domain "${d}"`,
    rulePackKeywordReason: (pk, s, p) => `Rule pack "${pk}": ${s} matched "${p}"`,
    rulePackDomainReason: (pk, s, d) => `Rule pack "${pk}": ${s} matched domain "${d}"`,
    rulePackAccountReason: (pk) => `Rule pack "${pk}": blocked account`,
    evidence: {
      matchedReason: 'Matched reason',
      matchedUid: 'Matched UID',
      matchedScope: 'Matched scope',
      crowdCount: 'Snapshot reports',
      effectiveThreshold: 'Effective threshold',
      highFollowerProtect: 'High-follower shield',
      highFollowerEnabled: 'Active (5× threshold)',
      highFollowerNotTriggered: 'Not triggered',
      dailyRate: 'Daily average',
      dailyMax: 'Daily limit',
      totalTweets: 'Total posts',
      windowHours: 'Window (hours)',
      windowSeen: 'Observed in browser',
      windowMax: 'Window limit',
      topLevelReplies: 'Top-level replies in thread',
      topLevelLimit: 'Top-level reply limit',
      focalAuthor: 'Original author',
      authorFollowers: 'Reply author followers',
      followers: 'Followers',
      bioLinkThreshold: 'Bio-link limit',
      blueFollowersThreshold: 'Blue-reply follower limit',
      weightedLength: 'Weighted length',
      minThreshold: 'Minimum required',
      maxThreshold: 'Max allowed length',
      duplicateCount: 'Duplicate count',
      matchedDomain: 'Matched domain',
      matchedHost: 'Matched host',
      rulePack: 'Rule pack',
    },
  },
  'zh-CN': {
    scopes: { text: '正文', bio: '简介', name: '昵称', url: '链接' },
    promotedAdReason: '原生推广广告',
    promotedAdBadge: '推广广告',
    localBlockBadge: (t) => `本地已拉黑${t ? ` [${t}]` : ''}`,
    localBlockReason: (t) => `本地黑名单${t ? ` (${t})` : ''}`,
    crowdBadge: (c, t) => `社区快照记录 ${c} 次${t ? `·${t}` : ''}`,
    crowdReason: (c, t) => `社区快照记录 ${c} 次${t ? ` [${t}]` : ''}`,
    highFreqDailyBadge: (r) => `历史日均 ${r} 条`,
    highFreqDailyReason: (r, max) => `高频账号: 历史日均 ${r} 条 (>${max})`,
    highFreqWindowReason: (h, c) => `短期刷屏: ${h}h 内刷到 ${c} 条`,
    highFreqTopLevelReplyReason: (count, max) =>
      `同贴连刷回复: 独立首层回复 ${count} 条 (>${max})`,
    youngAccountBadge: (d) => `新注册小号 (${d}天)`,
    youngAccountReason: (d) => `新注册小号: 注册仅 ${d} 天`,
    followRatioBadge: (fg, fl) => `关注比异常 (${fg}关注/${fl}粉)`,
    followRatioReason: (fg, fl) => `关注/粉丝比畸形 (${fg}关注 / ${fl}粉)`,
    defaultAvatarReplyReason: '三无默认头像小号回复',
    keywordReason: (s, p) => `${s}命中关键词「${p}」`,
    cloudKeywordReason: (s, l) => `${s}命中公共词库 (${l})`,
    engagementGiveawayReason: '口令引流 / 诱导转赞评',
    engagementFollowReason: '互关互赞刷粉水贴',
    impersonationReason: (sn) => `疑似高仿原推主 (@${sn})`,
    replyBioLinkReason: '评论区低粉私域导流号',
    replyCreatorBioWaterReason: '主页聚合外链叠加评论区极短水评',
    replyPureMediaReason: '评论区无文字纯配图刷楼',
    replyEmojiReason: '评论区纯表情/符号水评',
    replyShortReason: '评论区极短灌水回复',
    hashtagSpamReason: (c) => `标签堆砌: 含 ${c} 个 #Hashtag`,
    cashtagSpamReason: (c) => `币圈标签刷屏: 含 ${c} 个 $Cashtag`,
    langAllowReason: (l) => `非偏好语种推文 (${l})`,
    langBlockReason: (l) => `已屏蔽语种推文 (${l})`,
    grokShortMentionReason: '评论区 @grok 短召唤回复',
    grokHiddenReplyReason: '已隐藏 @grok 回复',
    replyDuplicateReason: '同贴重复复读水军回复',
    replyBlueMediaReason: '低粉个人蓝标无文字纯配图抢评',
    replyBlueWaterReason: '低粉个人蓝标短水评赚分成抢楼',
    replyBlueHighRateReason: (r) => `低粉个人蓝标高频抢评水军 (日均 ${r} 条)`,
    replyBlueStrictReason: '陌生低粉个人蓝标首层抢评',
    domainFilterReason: (s, d) => `${s}命中屏蔽域名「${d}」`,
    rulePackKeywordReason: (pk, s, p) => `规则包「${pk}」：${s}命中「${p}」`,
    rulePackDomainReason: (pk, s, d) => `规则包「${pk}」：${s}命中域名「${d}」`,
    rulePackAccountReason: (pk) => `规则包「${pk}」：屏蔽账号`,
    evidence: {
      matchedReason: '命中时原因',
      matchedUid: '命中账号 UID',
      matchedScope: '命中范围',
      crowdCount: '快照记录数',
      effectiveThreshold: '实际触发门槛',
      highFollowerProtect: '高粉保护',
      highFollowerEnabled: '启用（5 倍门槛）',
      highFollowerNotTriggered: '未触发',
      dailyRate: '历史日均',
      dailyMax: '日均上限',
      totalTweets: '总推文数',
      windowHours: '窗口小时数',
      windowSeen: '本浏览器观察数量',
      windowMax: '窗口上限',
      topLevelReplies: '同贴首层回复数',
      topLevelLimit: '首层回复上限',
      focalAuthor: '原推作者',
      authorFollowers: '当前账号粉丝',
      followers: '粉丝数',
      bioLinkThreshold: '外链门槛',
      blueFollowersThreshold: '蓝标抢评粉丝门槛',
      weightedLength: '加权长度',
      minThreshold: '最低门槛',
      maxThreshold: '最大允许长度',
      duplicateCount: '同贴重复次数',
      matchedDomain: '命中规则域名',
      matchedHost: '实际链接主机',
      rulePack: '所属规则包',
    },
  },
  'zh-TW': {
    scopes: { text: '內文', bio: '簡介', name: '暱稱', url: '連結' },
    promotedAdReason: '原生推廣廣告',
    promotedAdBadge: '推廣廣告',
    localBlockBadge: (t) => `本地已封鎖${t ? ` [${t}]` : ''}`,
    localBlockReason: (t) => `本地黑名單${t ? ` (${t})` : ''}`,
    crowdBadge: (c, t) => `社群快照記錄 ${c} 次${t ? `·${t}` : ''}`,
    crowdReason: (c, t) => `社群快照記錄 ${c} 次${t ? ` [${t}]` : ''}`,
    highFreqDailyBadge: (r) => `歷史日均 ${r} 則`,
    highFreqDailyReason: (r, max) => `高頻帳號: 歷史日均 ${r} 則 (>${max})`,
    highFreqWindowReason: (h, c) => `短期洗版: ${h}h 內出現 ${c} 則`,
    highFreqTopLevelReplyReason: (count, max) =>
      `同貼連刷回覆: 獨立首層回覆 ${count} 則 (>${max})`,
    youngAccountBadge: (d) => `新註冊小號 (${d}天)`,
    youngAccountReason: (d) => `新註冊小號: 註冊僅 ${d} 天`,
    followRatioBadge: (fg, fl) => `跟隨比異常 (${fg}跟隨/${fl}粉)`,
    followRatioReason: (fg, fl) => `跟隨/粉絲比異常 (${fg}跟隨 / ${fl}粉)`,
    defaultAvatarReplyReason: '預設頭像低粉小號回覆',
    keywordReason: (s, p) => `${s}命中關鍵字「${p}」`,
    cloudKeywordReason: (s, l) => `${s}命中公共詞庫 (${l})`,
    engagementGiveawayReason: '口令引流 / 誘導轉讚評',
    engagementFollowReason: '互追互讚洗粉水貼',
    impersonationReason: (sn) => `疑似高仿原推主 (@${sn})`,
    replyBioLinkReason: '回覆區低粉私域導流號',
    replyCreatorBioWaterReason: '主頁聚合外鏈疊加回覆區極短水評',
    replyPureMediaReason: '回覆區無文字純配圖洗版',
    replyEmojiReason: '回覆區純表情/符號灌水',
    replyShortReason: '回覆區極短灌水回覆',
    hashtagSpamReason: (c) => `標籤堆砌: 含 ${c} 個 #Hashtag`,
    cashtagSpamReason: (c) => `幣圈標籤洗版: 含 ${c} 個 $Cashtag`,
    langAllowReason: (l) => `非偏好語種推文 (${l})`,
    langBlockReason: (l) => `已封鎖語種推文 (${l})`,
    grokShortMentionReason: '回覆區 @grok 短召喚回覆',
    grokHiddenReplyReason: '已隱藏 @grok 回覆',
    replyDuplicateReason: '同貼重複洗版回覆',
    replyBlueMediaReason: '低粉個人藍標無文字純配圖搶評',
    replyBlueWaterReason: '低粉個人藍標短水評賺分潤搶樓',
    replyBlueHighRateReason: (r) => `低粉個人藍標高頻搶評水軍 (日均 ${r} 則)`,
    replyBlueStrictReason: '陌生低粉個人藍標首層搶評',
    domainFilterReason: (s, d) => `${s}命中封鎖網域「${d}」`,
    rulePackKeywordReason: (pk, s, p) => `規則包「${pk}」：${s}命中「${p}」`,
    rulePackDomainReason: (pk, s, d) => `規則包「${pk}」：${s}命中網域「${d}」`,
    rulePackAccountReason: (pk) => `規則包「${pk}」：封鎖帳號`,
    evidence: {
      matchedReason: '命中時原因',
      matchedUid: '命中帳號 UID',
      matchedScope: '命中範圍',
      crowdCount: '快照記錄數',
      effectiveThreshold: '實際觸發門檻',
      highFollowerProtect: '高粉保護',
      highFollowerEnabled: '啟用（5 倍門檻）',
      highFollowerNotTriggered: '未觸發',
      dailyRate: '歷史日均',
      dailyMax: '日均上限',
      totalTweets: '總推文數',
      windowHours: '視窗小時數',
      windowSeen: '本瀏覽器觀察數量',
      windowMax: '視窗上限',
      topLevelReplies: '同貼首層回覆數',
      topLevelLimit: '首層回覆上限',
      focalAuthor: '原推作者',
      authorFollowers: '目前帳號粉絲',
      followers: '粉絲數',
      bioLinkThreshold: '外鏈門檻',
      blueFollowersThreshold: '藍標搶評粉絲門檻',
      weightedLength: '加權長度',
      minThreshold: '最低門檻',
      maxThreshold: '最大允許長度',
      duplicateCount: '同貼重複次數',
      matchedDomain: '命中規則網域',
      matchedHost: '實際連結主機',
      rulePack: '所屬規則包',
    },
  },
  ja: {
    scopes: { text: '本文', bio: 'プロフィール', name: '名前', url: 'URL' },
    promotedAdReason: 'プロモーション広告',
    promotedAdBadge: '広告',
    localBlockBadge: (t) => `ローカルブロック済${t ? ` [${t}]` : ''}`,
    localBlockReason: (t) => `ローカルブロック${t ? ` (${t})` : ''}`,
    crowdBadge: (c, t) => `コミュニティ報告 ${c} 件${t ? `・${t}` : ''}`,
    crowdReason: (c, t) => `コミュニティ報告 ${c} 件${t ? ` [${t}]` : ''}`,
    highFreqDailyBadge: (r) => `日平均 ${r} 件`,
    highFreqDailyReason: (r, max) => `高頻度投稿: 日平均 ${r} 件 (>${max})`,
    highFreqWindowReason: (h, c) => `短時間連投: ${h}時間内に ${c} 件`,
    highFreqTopLevelReplyReason: (count, max) =>
      `同スレッド連投: 直リプ ${count} 件 (>${max})`,
    youngAccountBadge: (d) => `新規アカウント (${d}日)`,
    youngAccountReason: (d) => `新規アカウント: 作成から ${d} 日`,
    followRatioBadge: (fg, fl) => `フォロー比異常 (${fg}/${fl})`,
    followRatioReason: (fg, fl) => `不自然なフォロー比 (${fg}フォロー / ${fl}フォロワー)`,
    defaultAvatarReplyReason: '初期アイコンの低フォロワー返信',
    keywordReason: (s, p) => `${s}がキーワード「${p}」に一致`,
    cloudKeywordReason: (s, l) => `${s}が共有辞書に一致 (${l})`,
    engagementGiveawayReason: 'DM誘導・RTプレゼント企画スパム',
    engagementFollowReason: '相互フォロー・インプレ稼ぎ投稿',
    impersonationReason: (sn) => `投稿主 (@${sn}) のなりすまし疑い`,
    replyBioLinkReason: '返信欄の外部リンク誘導アカウント',
    replyCreatorBioWaterReason: 'プロフ集約リンク＋極短・定型リプ',
    replyPureMediaReason: '返信欄のテキストなし画像連投',
    replyEmojiReason: '返信欄の絵文字・記号のみスパム',
    replyShortReason: '返信欄の極短・定型スパム返信',
    hashtagSpamReason: (c) => `タグ過剰: #Hashtag ${c} 個`,
    cashtagSpamReason: (c) => `銘柄タグ連投: $Cashtag ${c} 個`,
    langAllowReason: (l) => `対象外言語のポスト (${l})`,
    langBlockReason: (l) => `除外言語のポスト (${l})`,
    grokShortMentionReason: '返信欄の短い @grok 呼び出し',
    grokHiddenReplyReason: '@grok の返信を非表示',
    replyDuplicateReason: '同スレッド内の重複コピペ返信',
    replyBlueMediaReason: '低フォロワー青バッジの無言メディア連投（インプレ稼ぎ）',
    replyBlueWaterReason: '低フォロワー青バッジの短文・定型リプ（インプレ稼ぎ）',
    replyBlueHighRateReason: (r) =>
      `低フォロワー青バッジの高頻度インプレ稼ぎ (日平均 ${r} 件)`,
    replyBlueStrictReason: '未フォローの低フォロワー青バッジによる直リプ',
    domainFilterReason: (s, d) => `${s}がブロック対象ドメイン「${d}」に一致`,
    rulePackKeywordReason: (pk, s, p) => `ルールパック「${pk}」: ${s}が「${p}」に一致`,
    rulePackDomainReason: (pk, s, d) => `ルールパック「${pk}」: ${s}がドメイン「${d}」に一致`,
    rulePackAccountReason: (pk) => `ルールパック「${pk}」: ブロック対象アカウント`,
    evidence: {
      matchedReason: '判定理由',
      matchedUid: '対象アカウント UID',
      matchedScope: '一致箇所',
      crowdCount: 'コミュニティ報告数',
      effectiveThreshold: '適用しきい値',
      highFollowerProtect: '大規模アカウント保護',
      highFollowerEnabled: '有効（5倍しきい値）',
      highFollowerNotTriggered: '対象外',
      dailyRate: '日平均投稿数',
      dailyMax: '日平均上限',
      totalTweets: '累計ポスト数',
      windowHours: '監視時間（時間）',
      windowSeen: '表示観測数',
      windowMax: '時間内上限',
      topLevelReplies: '同スレッド直リプ数',
      topLevelLimit: '直リプ上限',
      focalAuthor: '元ポスト作成者',
      authorFollowers: '返信者のフォロワー数',
      followers: 'フォロワー数',
      bioLinkThreshold: 'リンク判定上限',
      blueFollowersThreshold: '青バッジ判定フォロワー上限',
      weightedLength: '重み付き文字長',
      minThreshold: '最小しきい値',
      maxThreshold: '最大許容長',
      duplicateCount: '重複回数',
      matchedDomain: '一致ドメイン',
      matchedHost: '検出ホスト',
      rulePack: 'ルールパック',
    },
  },
  ko: {
    scopes: { text: '본문', bio: '소개', name: '이름', url: '링크' },
    promotedAdReason: '프로모션 광고',
    promotedAdBadge: '광고',
    localBlockBadge: (t) => `로컬 차단됨${t ? ` [${t}]` : ''}`,
    localBlockReason: (t) => `로컬 차단 목록${t ? ` (${t})` : ''}`,
    crowdBadge: (c, t) => `커뮤니티 신고 ${c}회${t ? `·${t}` : ''}`,
    crowdReason: (c, t) => `커뮤니티 신고 ${c}회${t ? ` [${t}]` : ''}`,
    highFreqDailyBadge: (r) => `일평균 ${r}건`,
    highFreqDailyReason: (r, max) => `고빈도 계정: 일평균 ${r}건 (>${max})`,
    highFreqWindowReason: (h, c) => `단기 도배: ${h}시간 내 ${c}건`,
    highFreqTopLevelReplyReason: (count, max) =>
      `동일 게시글 도배: 1차 답글 ${count}건 (>${max})`,
    youngAccountBadge: (d) => `신규 계정 (${d}일)`,
    youngAccountReason: (d) => `신규 계정: 가입 ${d}일`,
    followRatioBadge: (fg, fl) => `팔로우 비율 이상 (${fg}/${fl})`,
    followRatioReason: (fg, fl) => `비정상 팔로우 비율 (${fg} 팔로잉 / ${fl} 팔로워)`,
    defaultAvatarReplyReason: '기본 프로필 저팔로워 답글',
    keywordReason: (s, p) => `${s} 키워드 일치 "${p}"`,
    cloudKeywordReason: (s, l) => `${s} 공용 단어장 일치 (${l})`,
    engagementGiveawayReason: '댓글 키워드 DM 유도 / 이벤트 낚시',
    engagementFollowReason: '맞팔·하트 품앗이 스팸',
    impersonationReason: (sn) => `원작성자(@${sn}) 사칭 의심`,
    replyBioLinkReason: '답글창 외부 링크 유도 계정',
    replyCreatorBioWaterReason: '프로필 멀티링크 + 초단문 도배 답글',
    replyPureMediaReason: '텍스트 없는 이미지 도배 답글',
    replyEmojiReason: '이모지/기호만 있는 스팸 답글',
    replyShortReason: '초단문/상투적 도배 답글',
    hashtagSpamReason: (c) => `해시태그 과다: #Hashtag ${c}개`,
    cashtagSpamReason: (c) => `티커 도배: $Cashtag ${c}개`,
    langAllowReason: (l) => `선호 외 언어 게시물 (${l})`,
    langBlockReason: (l) => `차단된 언어 게시물 (${l})`,
    grokShortMentionReason: '답글창 짧은 @grok 호출',
    grokHiddenReplyReason: '숨겨진 @grok 답글',
    replyDuplicateReason: '동일 스레드 중복 복붙 답글',
    replyBlueMediaReason: '저팔로워 블루 인증 무텍스트 이미지 도배 답글',
    replyBlueWaterReason: '저팔로워 블루 인증 초단문 수익성 도배 답글',
    replyBlueHighRateReason: (r) =>
      `저팔로워 블루 인증 고빈도 도배 답글 (일평균 ${r}건)`,
    replyBlueStrictReason: '미팔로우 저팔로워 블루 인증 1차 답글',
    domainFilterReason: (s, d) => `${s} 차단 도메인 "${d}" 일치`,
    rulePackKeywordReason: (pk, s, p) => `규칙 팩 "${pk}": ${s} "${p}" 일치`,
    rulePackDomainReason: (pk, s, d) => `규칙 팩 "${pk}": ${s} 도메인 "${d}" 일치`,
    rulePackAccountReason: (pk) => `규칙 팩 "${pk}": 차단 목록 계정`,
    evidence: {
      matchedReason: '차단 사유',
      matchedUid: '적중 계정 UID',
      matchedScope: '일치 범위',
      crowdCount: '스냅샷 신고 수',
      effectiveThreshold: '실제 기준치',
      highFollowerProtect: '다수 팔로워 보호',
      highFollowerEnabled: '적용됨 (5배 기준)',
      highFollowerNotTriggered: '해당 없음',
      dailyRate: '일평균 게시 수',
      dailyMax: '일평균 상한',
      totalTweets: '총 게시물 수',
      windowHours: '관찰 시간(h)',
      windowSeen: '관찰된 게시물 수',
      windowMax: '시간당 상한',
      topLevelReplies: '동일 글 1차 답글 수',
      topLevelLimit: '1차 답글 상한',
      focalAuthor: '원글 작성자',
      authorFollowers: '현재 계정 팔로워',
      followers: '팔로워 수',
      bioLinkThreshold: '외부 링크 기준',
      blueFollowersThreshold: '블루 답글 팔로워 상한',
      weightedLength: '가중 길이',
      minThreshold: '최소 기준',
      maxThreshold: '최대 허용 길이',
      duplicateCount: '중복 횟수',
      matchedDomain: '일치 도메인',
      matchedHost: '감지된 호스트',
      rulePack: '규칙 팩',
    },
  },
  es: {
    scopes: { text: 'Texto', bio: 'Bio', name: 'Nombre', url: 'URL' },
    promotedAdReason: 'Anuncio promocionado',
    promotedAdBadge: 'Anuncio',
    localBlockBadge: (t) => `Bloqueado local${t ? ` [${t}]` : ''}`,
    localBlockReason: (t) => `Lista negra local${t ? ` (${t})` : ''}`,
    crowdBadge: (c, t) => `Reportes comunidad: ${c}${t ? ` · ${t}` : ''}`,
    crowdReason: (c, t) => `Reportes comunidad: ${c}${t ? ` [${t}]` : ''}`,
    highFreqDailyBadge: (r) => `Media ${r}/día`,
    highFreqDailyReason: (r, max) => `Alta frecuencia: ${r} posts/día (>${max})`,
    highFreqWindowReason: (h, c) => `Ráfaga: ${c} posts en ${h}h`,
    highFreqTopLevelReplyReason: (count, max) =>
      `Flood en el hilo: ${count} respuestas directas (>${max})`,
    youngAccountBadge: (d) => `Cuenta nueva (${d}d)`,
    youngAccountReason: (d) => `Cuenta recién creada: ${d} días`,
    followRatioBadge: (fg, fl) => `Ratio anómalo (${fg}/${fl})`,
    followRatioReason: (fg, fl) => `Ratio seguidos/seguidores anómalo (${fg}/${fl})`,
    defaultAvatarReplyReason: 'Respuesta con avatar por defecto y pocos seguidores',
    keywordReason: (s, p) => `${s} coincide con "${p}"`,
    cloudKeywordReason: (s, l) => `${s} coincide con filtro público (${l})`,
    engagementGiveawayReason: 'Cebo de interacción / sorteo por DM',
    engagementFollowReason: 'Spam de sígueme y te sigo',
    impersonationReason: (sn) => `Posible suplantación de @${sn}`,
    replyBioLinkReason: 'Respuesta con enlace externo de captación',
    replyCreatorBioWaterReason:
      'Enlace múltiple en bio con respuesta ultracorta',
    replyPureMediaReason: 'Respuesta de solo imagen sin texto',
    replyEmojiReason: 'Respuesta de solo emojis/símbolos',
    replyShortReason: 'Respuesta ultracorta o genérica',
    hashtagSpamReason: (c) => `Exceso de etiquetas: ${c} #Hashtags`,
    cashtagSpamReason: (c) => `Spam cripto: ${c} $Cashtags`,
    langAllowReason: (l) => `Idioma no preferido (${l})`,
    langBlockReason: (l) => `Idioma bloqueado (${l})`,
    grokShortMentionReason: 'Mención breve a @grok en respuestas',
    grokHiddenReplyReason: 'Respuesta de @grok oculta',
    replyDuplicateReason: 'Respuesta duplicada en el mismo hilo',
    replyBlueMediaReason:
      'Respuesta Blue de pocos seguidores solo con imagen/video',
    replyBlueWaterReason:
      'Respuesta Blue breve de relleno para alcance',
    replyBlueHighRateReason: (r) =>
      `Cuenta Blue masiva en respuestas (${r} posts/día)`,
    replyBlueStrictReason:
      'Respuesta directa de cuenta Blue no seguida con pocos seguidores',
    domainFilterReason: (s, d) => `${s} coincide con el dominio bloqueado "${d}"`,
    rulePackKeywordReason: (pk, s, p) => `Paquete "${pk}": ${s} coincide con "${p}"`,
    rulePackDomainReason: (pk, s, d) => `Paquete "${pk}": ${s} coincide con dominio "${d}"`,
    rulePackAccountReason: (pk) => `Paquete "${pk}": cuenta bloqueada`,
    evidence: {
      matchedReason: 'Motivo detectado',
      matchedUid: 'UID detectado',
      matchedScope: 'Ámbito',
      crowdCount: 'Reportes en instantánea',
      effectiveThreshold: 'Umbral aplicado',
      highFollowerProtect: 'Protección cuenta grande',
      highFollowerEnabled: 'Activa (umbral ×5)',
      highFollowerNotTriggered: 'No aplica',
      dailyRate: 'Media diaria',
      dailyMax: 'Límite diario',
      totalTweets: 'Posts totales',
      windowHours: 'Ventana (horas)',
      windowSeen: 'Vistos en sesión',
      windowMax: 'Límite en ventana',
      topLevelReplies: 'Respuestas directas en hilo',
      topLevelLimit: 'Límite de respuestas directas',
      focalAuthor: 'Autor original',
      authorFollowers: 'Seguidores del autor',
      followers: 'Seguidores',
      bioLinkThreshold: 'Límite enlaces bio',
      blueFollowersThreshold: 'Límite seguidores Blue',
      weightedLength: 'Longitud ponderada',
      minThreshold: 'Mínimo requerido',
      maxThreshold: 'Longitud máx. permitida',
      duplicateCount: 'Veces repetido',
      matchedDomain: 'Dominio coincidente',
      matchedHost: 'Host detectado',
      rulePack: 'Paquete de reglas',
    },
  },
  pt: {
    scopes: { text: 'Texto', bio: 'Bio', name: 'Nome', url: 'URL' },
    promotedAdReason: 'Anúncio promovido',
    promotedAdBadge: 'Anúncio',
    localBlockBadge: (t) => `Bloqueado local${t ? ` [${t}]` : ''}`,
    localBlockReason: (t) => `Lista de bloqueio local${t ? ` (${t})` : ''}`,
    crowdBadge: (c, t) => `Relatos da comunidade: ${c}${t ? ` · ${t}` : ''}`,
    crowdReason: (c, t) => `Relatos da comunidade: ${c}${t ? ` [${t}]` : ''}`,
    highFreqDailyBadge: (r) => `Média ${r}/dia`,
    highFreqDailyReason: (r, max) => `Alta frequência: ${r} posts/dia (>${max})`,
    highFreqWindowReason: (h, c) => `Rajada: ${c} posts em ${h}h`,
    highFreqTopLevelReplyReason: (count, max) =>
      `Flood no tópico: ${count} respostas diretas (>${max})`,
    youngAccountBadge: (d) => `Conta nova (${d}d)`,
    youngAccountReason: (d) => `Conta recém-criada: ${d} dias`,
    followRatioBadge: (fg, fl) => `Proporção anômala (${fg}/${fl})`,
    followRatioReason: (fg, fl) => `Proporção seguindo/seguidores anômala (${fg}/${fl})`,
    defaultAvatarReplyReason: 'Resposta com avatar padrão e poucos seguidores',
    keywordReason: (s, p) => `${s} corresponde a "${p}"`,
    cloudKeywordReason: (s, l) => `${s} corresponde à lista pública (${l})`,
    engagementGiveawayReason: 'Isca de engajamento / sorteio via DM',
    engagementFollowReason: 'Spam de troca de seguidores',
    impersonationReason: (sn) => `Suspeita de imitação de @${sn}`,
    replyBioLinkReason: 'Resposta de captação com link na bio',
    replyCreatorBioWaterReason:
      'Link agregador na bio com resposta ultracurta',
    replyPureMediaReason: 'Resposta apenas com mídia sem texto',
    replyEmojiReason: 'Resposta apenas com emojis/símbolos',
    replyShortReason: 'Resposta ultracurta ou repetitiva',
    hashtagSpamReason: (c) => `Excesso de tags: ${c} #Hashtags`,
    cashtagSpamReason: (c) => `Spam de tickers: ${c} $Cashtags`,
    langAllowReason: (l) => `Idioma fora da preferência (${l})`,
    langBlockReason: (l) => `Idioma bloqueado (${l})`,
    grokShortMentionReason: 'Menção curta a @grok nas respostas',
    grokHiddenReplyReason: 'Resposta do @grok ocultada',
    replyDuplicateReason: 'Resposta duplicada no mesmo tópico',
    replyBlueMediaReason:
      'Resposta Blue de poucos seguidores apenas com mídia',
    replyBlueWaterReason:
      'Resposta Blue curta e genérica para alcance',
    replyBlueHighRateReason: (r) =>
      `Conta Blue de alta frequência nas respostas (${r}/dia)`,
    replyBlueStrictReason:
      'Resposta direta de conta Blue não seguida com poucos seguidores',
    domainFilterReason: (s, d) => `${s} corresponde ao domínio bloqueado "${d}"`,
    rulePackKeywordReason: (pk, s, p) => `Pacote "${pk}": ${s} corresponde a "${p}"`,
    rulePackDomainReason: (pk, s, d) => `Pacote "${pk}": ${s} corresponde ao domínio "${d}"`,
    rulePackAccountReason: (pk) => `Pacote "${pk}": conta bloqueada`,
    evidence: {
      matchedReason: 'Motivo registrado',
      matchedUid: 'UID correspondente',
      matchedScope: 'Escopo',
      crowdCount: 'Relatos no snapshot',
      effectiveThreshold: 'Limite efetivo',
      highFollowerProtect: 'Proteção de conta grande',
      highFollowerEnabled: 'Ativa (limite ×5)',
      highFollowerNotTriggered: 'Não acionada',
      dailyRate: 'Média diária',
      dailyMax: 'Limite diário',
      totalTweets: 'Total de posts',
      windowHours: 'Janela (horas)',
      windowSeen: 'Vistos no navegador',
      windowMax: 'Limite na janela',
      topLevelReplies: 'Respostas diretas no tópico',
      topLevelLimit: 'Limite de respostas diretas',
      focalAuthor: 'Autor original',
      authorFollowers: 'Seguidores da conta',
      followers: 'Seguidores',
      bioLinkThreshold: 'Limite de link na bio',
      blueFollowersThreshold: 'Limite de seguidores Blue',
      weightedLength: 'Comprimento ponderado',
      minThreshold: 'Mínimo exigido',
      maxThreshold: 'Comprimento máx.',
      duplicateCount: 'Repetições no tópico',
      matchedDomain: 'Domínio correspondente',
      matchedHost: 'Host detectado',
      rulePack: 'Pacote de regras',
    },
  },
  fr: {
    scopes: { text: 'Texte', bio: 'Bio', name: 'Nom', url: 'URL' },
    promotedAdReason: 'Contenu sponsorisé',
    promotedAdBadge: 'Sponsorisé',
    localBlockBadge: (t) => `Bloqué localement${t ? ` [${t}]` : ''}`,
    localBlockReason: (t) => `Liste noire locale${t ? ` (${t})` : ''}`,
    crowdBadge: (c, t) => `Signalements : ${c}${t ? ` · ${t}` : ''}`,
    crowdReason: (c, t) => `Signalements communauté : ${c}${t ? ` [${t}]` : ''}`,
    highFreqDailyBadge: (r) => `Moy. ${r}/jour`,
    highFreqDailyReason: (r, max) => `Haute fréquence : ${r} posts/j (>${max})`,
    highFreqWindowReason: (h, c) => `Rafale : ${c} posts en ${h}h`,
    highFreqTopLevelReplyReason: (count, max) =>
      `Flood dans le fil : ${count} réponses directes (>${max})`,
    youngAccountBadge: (d) => `Compte récent (${d}j)`,
    youngAccountReason: (d) => `Compte récent : créé il y a ${d} j`,
    followRatioBadge: (fg, fl) => `Ratio anormal (${fg}/${fl})`,
    followRatioReason: (fg, fl) => `Ratio abonnements/abonnés anormal (${fg}/${fl})`,
    defaultAvatarReplyReason: 'Réponse d’un petit compte sans avatar',
    keywordReason: (s, p) => `${s} contient « ${p} »`,
    cloudKeywordReason: (s, l) => `${s} correspond au filtre public (${l})`,
    engagementGiveawayReason: 'Appât à commentaires / concours MP',
    engagementFollowReason: 'Spam d’échange d’abonnements',
    impersonationReason: (sn) => `Usurpation probable de @${sn}`,
    replyBioLinkReason: 'Réponse promotionnelle avec lien en bio',
    replyCreatorBioWaterReason:
      'Lien multi-profil en bio avec réponse ultra-courte',
    replyPureMediaReason: 'Réponse média sans texte',
    replyEmojiReason: 'Réponse composée uniquement d’émojis',
    replyShortReason: 'Réponse ultra-courte ou générique',
    hashtagSpamReason: (c) => `Abus de tags : ${c} #Hashtags`,
    cashtagSpamReason: (c) => `Spam crypto : ${c} $Cashtags`,
    langAllowReason: (l) => `Langue non retenue (${l})`,
    langBlockReason: (l) => `Langue masquée (${l})`,
    grokShortMentionReason: 'Mention courte @grok en réponse',
    grokHiddenReplyReason: 'Réponse @grok masquée',
    replyDuplicateReason: 'Réponse dupliquée dans ce fil',
    replyBlueMediaReason:
      'Réponse Blue peu suivie uniquement média (chasse aux vues)',
    replyBlueWaterReason:
      'Réponse Blue courte et générique (chasse aux vues)',
    replyBlueHighRateReason: (r) =>
      `Compte Blue hyperactif en réponses (${r}/j)`,
    replyBlueStrictReason:
      'Réponse directe d’un compte Blue non suivi à peu d’abonnés',
    domainFilterReason: (s, d) => `${s} correspond au domaine bloqué « ${d} »`,
    rulePackKeywordReason: (pk, s, p) => `Pack « ${pk} » : ${s} contient « ${p} »`,
    rulePackDomainReason: (pk, s, d) => `Pack « ${pk} » : ${s} correspond au domaine « ${d} »`,
    rulePackAccountReason: (pk) => `Pack « ${pk} » : compte bloqué`,
    evidence: {
      matchedReason: 'Motif détecté',
      matchedUid: 'UID détecté',
      matchedScope: 'Portée',
      crowdCount: 'Signalements',
      effectiveThreshold: 'Seuil effectif',
      highFollowerProtect: 'Protection grand compte',
      highFollowerEnabled: 'Active (seuil ×5)',
      highFollowerNotTriggered: 'Non déclenchée',
      dailyRate: 'Moyenne quotidienne',
      dailyMax: 'Limite quotidienne',
      totalTweets: 'Total de posts',
      windowHours: 'Fenêtre (heures)',
      windowSeen: 'Observés ici',
      windowMax: 'Limite fenêtre',
      topLevelReplies: 'Réponses directes dans le fil',
      topLevelLimit: 'Limite de réponses directes',
      focalAuthor: 'Auteur d’origine',
      authorFollowers: 'Abonnés du compte',
      followers: 'Abonnés',
      bioLinkThreshold: 'Seuil lien bio',
      blueFollowersThreshold: 'Seuil abonnés Blue',
      weightedLength: 'Longueur pondérée',
      minThreshold: 'Minimum requis',
      maxThreshold: 'Longueur max. autorisée',
      duplicateCount: 'Occurrences en doublon',
      matchedDomain: 'Domaine correspondant',
      matchedHost: 'Hôte détecté',
      rulePack: 'Pack de règles',
    },
  },
  de: {
    scopes: { text: 'Text', bio: 'Bio', name: 'Name', url: 'URL' },
    promotedAdReason: 'Gesponserte Anzeige',
    promotedAdBadge: 'Anzeige',
    localBlockBadge: (t) => `Lokal blockiert${t ? ` [${t}]` : ''}`,
    localBlockReason: (t) => `Lokale Sperrliste${t ? ` (${t})` : ''}`,
    crowdBadge: (c, t) => `Community-Meldungen: ${c}${t ? ` · ${t}` : ''}`,
    crowdReason: (c, t) => `Community-Meldungen: ${c}${t ? ` [${t}]` : ''}`,
    highFreqDailyBadge: (r) => `Ø ${r}/Tag`,
    highFreqDailyReason: (r, max) => `Hohe Frequenz: Ø ${r} Posts/Tag (>${max})`,
    highFreqWindowReason: (h, c) => `Kurzzeit-Flut: ${c} Posts in ${h}h`,
    highFreqTopLevelReplyReason: (count, max) =>
      `Thread-Flut: ${count} direkte Antworten (>${max})`,
    youngAccountBadge: (d) => `Neues Konto (${d}T)`,
    youngAccountReason: (d) => `Neues Konto: erst ${d} Tage alt`,
    followRatioBadge: (fg, fl) => `Auffällige Quote (${fg}/${fl})`,
    followRatioReason: (fg, fl) => `Auffälliges Folge-Verhältnis (${fg}/${fl})`,
    defaultAvatarReplyReason: 'Antwort mit Standard-Avatar & wenig Followern',
    keywordReason: (s, p) => `${s} trifft Stichwort „${p}“`,
    cloudKeywordReason: (s, l) => `${s} trifft öffentliches Paket (${l})`,
    engagementGiveawayReason: 'Kommentar-DM-Köder / Gewinnspiel-Bait',
    engagementFollowReason: 'Follow-for-Follow-Spam',
    impersonationReason: (sn) => `Nachahmer-Verdacht (@${sn})`,
    replyBioLinkReason: 'Antwort-Konto mit Funnel-Link in der Bio',
    replyCreatorBioWaterReason:
      'Bio-Sammellink mit extrem kurzer Floskel-Antwort',
    replyPureMediaReason: 'Textlose Medien-Antwortflut',
    replyEmojiReason: 'Reine Emoji-/Symbol-Antwort',
    replyShortReason: 'Extrem kurze / Floskel-Antwort',
    hashtagSpamReason: (c) => `Tag-Überladung: ${c} #Hashtags`,
    cashtagSpamReason: (c) => `Ticker-Spam: ${c} $Cashtags`,
    langAllowReason: (l) => `Nicht gewählte Sprache (${l})`,
    langBlockReason: (l) => `Blockierte Sprache (${l})`,
    grokShortMentionReason: 'Kurzer @grok-Aufruf in Antworten',
    grokHiddenReplyReason: 'Ausgeblendete @grok-Antwort',
    replyDuplicateReason: 'Doppelte Copy-Paste-Antwort im Thread',
    replyBlueMediaReason:
      'Textlose Medien-Antwort eines Blue-Kontos mit wenig Followern',
    replyBlueWaterReason:
      'Kurze Floskel-Antwort eines Blue-Kontos (Reichweiten-Farming)',
    replyBlueHighRateReason: (r) =>
      `Dauer-Antwort-Spam eines Blue-Kontos (${r}/Tag)`,
    replyBlueStrictReason:
      'Direkte Antwort eines fremden Blue-Kontos mit wenig Followern',
    domainFilterReason: (s, d) => `${s} trifft blockierte Domain „${d}“`,
    rulePackKeywordReason: (pk, s, p) => `Regelpaket „${pk}“: ${s} trifft „${p}“`,
    rulePackDomainReason: (pk, s, d) => `Regelpaket „${pk}“: ${s} trifft Domain „${d}“`,
    rulePackAccountReason: (pk) => `Regelpaket „${pk}“: blockiertes Konto`,
    evidence: {
      matchedReason: 'Auslösegrund',
      matchedUid: 'Betroffene UID',
      matchedScope: 'Bereich',
      crowdCount: 'Snapshot-Meldungen',
      effectiveThreshold: 'Aktiver Schwellenwert',
      highFollowerProtect: 'Großkonten-Schutz',
      highFollowerEnabled: 'Aktiv (5× Schwelle)',
      highFollowerNotTriggered: 'Nicht ausgelöst',
      dailyRate: 'Tagesschnitt',
      dailyMax: 'Tageslimit',
      totalTweets: 'Posts gesamt',
      windowHours: 'Zeitfenster (Std.)',
      windowSeen: 'Im Browser gesehen',
      windowMax: 'Fensterlimit',
      topLevelReplies: 'Direkte Antworten im Thread',
      topLevelLimit: 'Limit direkter Antworten',
      focalAuthor: 'Ursprungsautor',
      authorFollowers: 'Follower des Kontos',
      followers: 'Follower',
      bioLinkThreshold: 'Bio-Link-Schwelle',
      blueFollowersThreshold: 'Blue-Follower-Schwelle',
      weightedLength: 'Gewichtete Länge',
      minThreshold: 'Mindestwert',
      maxThreshold: 'Max. erlaubte Länge',
      duplicateCount: 'Wiederholungen',
      matchedDomain: 'Treffer-Domain',
      matchedHost: 'Erkannter Host',
      rulePack: 'Regelpaket',
    },
  },
  ru: {
    scopes: { text: 'Текст', bio: 'О себе', name: 'Имя', url: 'Ссылка' },
    promotedAdReason: 'Рекламный пост',
    promotedAdBadge: 'Реклама',
    localBlockBadge: (t) => `В локальном ЧС${t ? ` [${t}]` : ''}`,
    localBlockReason: (t) => `Локальный ЧС${t ? ` (${t})` : ''}`,
    crowdBadge: (c, t) => `Жалоб сообщества: ${c}${t ? ` · ${t}` : ''}`,
    crowdReason: (c, t) => `Жалоб сообщества: ${c}${t ? ` [${t}]` : ''}`,
    highFreqDailyBadge: (r) => `${r} пост./день`,
    highFreqDailyReason: (r, max) => `Частый постинг: ${r} в день (>${max})`,
    highFreqWindowReason: (h, c) => `Всплеск: ${c} пост. за ${h}ч`,
    highFreqTopLevelReplyReason: (count, max) =>
      `Флуд в ветке: ${count} прямых ответов (>${max})`,
    youngAccountBadge: (d) => `Новый аккаунт (${d}д)`,
    youngAccountReason: (d) => `Новый аккаунт: создан ${d} дн. назад`,
    followRatioBadge: (fg, fl) => `Перекос подписок (${fg}/${fl})`,
    followRatioReason: (fg, fl) => `Аномальное число подписок (${fg} / ${fl})`,
    defaultAvatarReplyReason: 'Ответ аккаунта без аватара с малым числом подписчиков',
    keywordReason: (s, p) => `${s}: совпадение «${p}»`,
    cloudKeywordReason: (s, l) => `${s}: общий словарь (${l})`,
    engagementGiveawayReason: 'Байт на комментарии / рассылка в ЛС',
    engagementFollowReason: 'Спам взаимными подписками',
    impersonationReason: (sn) => `Подозрение на клон автора (@${sn})`,
    replyBioLinkReason: 'Перегон трафика по ссылке в био в ответах',
    replyCreatorBioWaterReason:
      'Мультиссылка в био со сверхкоротким ответом',
    replyPureMediaReason: 'Спам картинками без текста в ответах',
    replyEmojiReason: 'Ответ только из эмодзи/символов',
    replyShortReason: 'Сверхкороткий / шаблонный ответ',
    hashtagSpamReason: (c) => `Переспам тегами: ${c} #Hashtag`,
    cashtagSpamReason: (c) => `Крипто-спам: ${c} $Cashtag`,
    langAllowReason: (l) => `Язык вне списка (${l})`,
    langBlockReason: (l) => `Скрытый язык (${l})`,
    grokShortMentionReason: 'Короткий вызов @grok в ответах',
    grokHiddenReplyReason: 'Скрытый ответ @grok',
    replyDuplicateReason: 'Повторяющийся ответ в ветке',
    replyBlueMediaReason:
      'Медиа-спам без текста от Blue-аккаунта с малым числом подписчиков',
    replyBlueWaterReason:
      'Короткий шаблонный ответ Blue-аккаунта ради охватов',
    replyBlueHighRateReason: (r) =>
      `Массовый спам ответами от Blue-аккаунта (${r}/день)`,
    replyBlueStrictReason:
      'Прямой ответ незнакомого Blue-аккаунта с малым числом подписчиков',
    domainFilterReason: (s, d) => `${s}: заблокированный домен «${d}»`,
    rulePackKeywordReason: (pk, s, p) => `Набор «${pk}»: ${s} — совпадение «${p}»`,
    rulePackDomainReason: (pk, s, d) => `Набор «${pk}»: ${s} — домен «${d}»`,
    rulePackAccountReason: (pk) => `Набор «${pk}»: аккаунт в ЧС`,
    evidence: {
      matchedReason: 'Причина срабатывания',
      matchedUid: 'UID аккаунта',
      matchedScope: 'Область совпадения',
      crowdCount: 'Отметок в снимке',
      effectiveThreshold: 'Порог срабатывания',
      highFollowerProtect: 'Защита крупных аккаунтов',
      highFollowerEnabled: 'Активна (порог ×5)',
      highFollowerNotTriggered: 'Не применялась',
      dailyRate: 'Среднее в день',
      dailyMax: 'Дневной лимит',
      totalTweets: 'Всего постов',
      windowHours: 'Окно (часов)',
      windowSeen: 'Замечено в ленте',
      windowMax: 'Лимит окна',
      topLevelReplies: 'Прямых ответов в ветке',
      topLevelLimit: 'Лимит прямых ответов',
      focalAuthor: 'Автор треда',
      authorFollowers: 'Подписчики аккаунта',
      followers: 'Подписчики',
      bioLinkThreshold: 'Лимит для био-ссылок',
      blueFollowersThreshold: 'Порог подписчиков Blue',
      weightedLength: 'Взвешенная длина',
      minThreshold: 'Мин. порог',
      maxThreshold: 'Макс. допустимая длина',
      duplicateCount: 'Число повторов',
      matchedDomain: 'Совпавший домен',
      matchedHost: 'Обнаруженный хост',
      rulePack: 'Набор правил',
    },
  },
};

export function getEngineMessages(locale: SupportedLocale): EngineMessages {
  return Object.prototype.hasOwnProperty.call(ENGINE_MESSAGES, locale)
    ? ENGINE_MESSAGES[locale]
    : ENGINE_MESSAGES.en;
}

export interface BridgeMessages {
  notLoggedIn: string;
  accountMismatch: string;
  invalidHandle: string;
  sessionIncomplete: string;
  unconfirmedTarget: string;
  invalidCursor: string;
  handleNotFound: (handle: string) => string;
  httpStatus: (status: number) => string;
  requestFailed: string;
  accountSwitched: string;
  blockUnconfirmed: string;
  muteUnconfirmed: string;
  invalidBlockPage: string;
  requestTimeout: string;
}

const BRIDGE_MESSAGES: Record<SupportedLocale, BridgeMessages> = {
  en: {
    notLoggedIn: 'Not signed in to X on this tab',
    accountMismatch: 'Active X account changed; action cancelled',
    invalidHandle: 'Invalid handle format',
    sessionIncomplete: 'X session incomplete; please refresh or sign in again',
    unconfirmedTarget: 'Target UID or active viewer could not be verified',
    invalidCursor: 'Invalid pagination cursor',
    handleNotFound: (h) => `Could not find @${h} on X; check spelling or enter numeric UID`,
    httpStatus: (s) => `X returned HTTP ${s}`,
    requestFailed: 'X could not complete the request; check your login status',
    accountSwitched: 'X account changed; outcome unconfirmed',
    blockUnconfirmed: 'X did not confirm the block; outcome unconfirmed',
    muteUnconfirmed: 'X did not confirm the mute; outcome unconfirmed',
    invalidBlockPage: 'Invalid blocklist pagination response from X',
    requestTimeout: 'X request timed out; outcome unconfirmed',
  },
  'zh-CN': {
    notLoggedIn: '当前标签页未登录 X',
    accountMismatch: '当前 X 账号已变化，已停止本次操作',
    invalidHandle: 'Handle 格式无效',
    sessionIncomplete: 'X 登录状态不完整，请刷新或重新登录',
    unconfirmedTarget: '目标 UID 或当前账号未确认',
    invalidCursor: '分页游标无效',
    handleNotFound: (h) => `未在 X 找到 @${h}，请检查拼写或直接输入数字 UID`,
    httpStatus: (s) => `X 返回 HTTP ${s}`,
    requestFailed: 'X 未能完成请求，请检查登录状态后重试',
    accountSwitched: 'X 账号已切换，结果未确认',
    blockUnconfirmed: 'X 未确认目标账号已拉黑，结果未确认',
    muteUnconfirmed: 'X 未确认目标账号已静音，结果未确认',
    invalidBlockPage: 'X 黑名单分页响应无效',
    requestTimeout: 'X 请求超时，结果未确认',
  },
  'zh-TW': {
    notLoggedIn: '目前分頁未登入 X',
    accountMismatch: '目前 X 帳號已變更，已停止本次操作',
    invalidHandle: 'Handle 格式無效',
    sessionIncomplete: 'X 登入狀態不完整，請重新整理或重新登入',
    unconfirmedTarget: '目標 UID 或目前帳號未確認',
    invalidCursor: '分頁游標無效',
    handleNotFound: (h) => `未在 X 找到 @${h}，請檢查拼寫或直接輸入數字 UID`,
    httpStatus: (s) => `X 回傳 HTTP ${s}`,
    requestFailed: 'X 未能完成請求，請檢查登入狀態後重試',
    accountSwitched: 'X 帳號已切換，結果未確認',
    blockUnconfirmed: 'X 未確認目標帳號已封鎖，結果未確認',
    muteUnconfirmed: 'X 未確認目標帳號已靜音，結果未確認',
    invalidBlockPage: 'X 黑名單分頁回應無效',
    requestTimeout: 'X 請求逾時，結果未確認',
  },
  ja: {
    notLoggedIn: 'このタブで X にログインしていません',
    accountMismatch: 'X アカウントが切り替わったため操作を中止しました',
    invalidHandle: 'Handle の形式が無効です',
    sessionIncomplete: 'X のログイン状態が不完全です。再読み込みしてください',
    unconfirmedTarget: '対象 UID または現在のアカウントを確認できません',
    invalidCursor: 'ページネーションカーソルが無効です',
    handleNotFound: (h) => `X 上で @${h} が見つかりません。綴りを確認するか数字 UID を入力してください`,
    httpStatus: (s) => `X が HTTP ${s} を返しました`,
    requestFailed: 'X がリクエストを完了できませんでした。ログイン状態を確認してください',
    accountSwitched: 'X アカウントが切り替わりました（結果未確認）',
    blockUnconfirmed: 'X からブロック完了の確認が得られませんでした',
    muteUnconfirmed: 'X からミュート完了の確認が得られませんでした',
    invalidBlockPage: 'X ブロック一覧の応答形式が無効です',
    requestTimeout: 'X へのリクエストがタイムアウトしました（結果未確認）',
  },
  ko: {
    notLoggedIn: '현재 탭에서 X에 로그인되어 있지 않습니다',
    accountMismatch: '현재 X 계정이 변경되어 작업을 중단했습니다',
    invalidHandle: '유효하지 않은 Handle 형식입니다',
    sessionIncomplete: 'X 로그인 세션이 불완전합니다. 새로고침 후 다시 시도하세요',
    unconfirmedTarget: '대상 UID 또는 현재 계정을 확인할 수 없습니다',
    invalidCursor: '페이지 커서가 유효하지 않습니다',
    handleNotFound: (h) => `X에서 @${h} 계정을 찾지 못했습니다. 철자를 확인하거나 숫자 UID를 입력하세요`,
    httpStatus: (s) => `X 서버 응답: HTTP ${s}`,
    requestFailed: 'X 요청을 완료하지 못했습니다. 로그인 상태를 확인하세요',
    accountSwitched: 'X 계정이 전환되어 결과를 확인할 수 없습니다',
    blockUnconfirmed: 'X에서 차단 완료가 확인되지 않았습니다',
    muteUnconfirmed: 'X에서 뮤트 완료가 확인되지 않았습니다',
    invalidBlockPage: 'X 차단 목록 페이지 응답이 올바르지 않습니다',
    requestTimeout: 'X 요청 시간이 초과되었습니다 (결과 미확인)',
  },
  es: {
    notLoggedIn: 'No has iniciado sesión en X en esta pestaña',
    accountMismatch: 'La cuenta activa de X cambió; operación cancelada',
    invalidHandle: 'Formato de @handle no válido',
    sessionIncomplete: 'Sesión de X incompleta; recarga o vuelve a iniciar sesión',
    unconfirmedTarget: 'No se pudo confirmar el UID de destino o la cuenta actual',
    invalidCursor: 'Cursor de paginación no válido',
    handleNotFound: (h) => `No se encontró @${h} en X; revisa la ortografía o introduce el UID numérico`,
    httpStatus: (s) => `X devolvió HTTP ${s}`,
    requestFailed: 'X no pudo completar la solicitud; verifica tu sesión',
    accountSwitched: 'La cuenta de X cambió; resultado sin confirmar',
    blockUnconfirmed: 'X no confirmó el bloqueo; resultado sin confirmar',
    muteUnconfirmed: 'X no confirmó el silenciamiento; resultado sin confirmar',
    invalidBlockPage: 'Respuesta de paginación de bloqueados no válida',
    requestTimeout: 'Tiempo de espera agotado en X; resultado sin confirmar',
  },
  pt: {
    notLoggedIn: 'Você não está conectado ao X nesta aba',
    accountMismatch: 'A conta ativa do X mudou; operação interrompida',
    invalidHandle: 'Formato de @handle inválido',
    sessionIncomplete: 'Sessão do X incompleta; atualize a página ou faça login novamente',
    unconfirmedTarget: 'UID de destino ou conta atual não confirmados',
    invalidCursor: 'Cursor de paginação inválido',
    handleNotFound: (h) => `Não foi possível encontrar @${h} no X; verifique a grafia ou insira o UID numérico`,
    httpStatus: (s) => `O X retornou HTTP ${s}`,
    requestFailed: 'O X não pôde concluir a solicitação; verifique seu login',
    accountSwitched: 'A conta do X foi alterada; resultado não confirmado',
    blockUnconfirmed: 'O X não confirmou o bloqueio; resultado não confirmado',
    muteUnconfirmed: 'O X não confirmou o silenciamento; resultado não confirmado',
    invalidBlockPage: 'Resposta de paginação da lista de bloqueio inválida',
    requestTimeout: 'Tempo esgotado na solicitação ao X; resultado não confirmado',
  },
  fr: {
    notLoggedIn: 'Non connecté à X dans cet onglet',
    accountMismatch: 'Le compte X actif a changé ; opération annulée',
    invalidHandle: 'Format de @handle invalide',
    sessionIncomplete: 'Session X incomplète ; actualisez ou reconnectez-vous',
    unconfirmedTarget: 'UID cible ou compte actuel non confirmé',
    invalidCursor: 'Curseur de pagination invalide',
    handleNotFound: (h) => `@${h} introuvable sur X ; vérifiez l’orthographe ou saisissez l’UID numérique`,
    httpStatus: (s) => `X a renvoyé HTTP ${s}`,
    requestFailed: 'X n’a pas pu traiter la requête ; vérifiez votre connexion',
    accountSwitched: 'Le compte X a changé ; résultat non confirmé',
    blockUnconfirmed: 'X n’a pas confirmé le blocage ; résultat non confirmé',
    muteUnconfirmed: 'X n’a pas confirmé le masquage ; résultat non confirmé',
    invalidBlockPage: 'Réponse de pagination de la liste de blocage invalide',
    requestTimeout: 'Délai d’attente X dépassé ; résultat non confirmé',
  },
  de: {
    notLoggedIn: 'In diesem Tab nicht bei X angemeldet',
    accountMismatch: 'Aktives X-Konto hat gewechselt; Vorgang abgebrochen',
    invalidHandle: 'Ungültiges @Handle-Format',
    sessionIncomplete: 'X-Sitzung unvollständig; bitte neu laden oder erneut anmelden',
    unconfirmedTarget: 'Ziel-UID oder aktives Konto nicht bestätigt',
    invalidCursor: 'Ungültiger Seiten-Cursor',
    handleNotFound: (h) => `@${h} auf X nicht gefunden; Schreibweise prüfen oder numerische UID eingeben`,
    httpStatus: (s) => `X antwortete mit HTTP ${s}`,
    requestFailed: 'X konnte die Anfrage nicht abschließen; Anmeldung prüfen',
    accountSwitched: 'X-Konto gewechselt; Ergebnis unbestätigt',
    blockUnconfirmed: 'X hat die Blockierung nicht bestätigt; Ergebnis unbestätigt',
    muteUnconfirmed: 'X hat die Stummschaltung nicht bestätigt; Ergebnis unbestätigt',
    invalidBlockPage: 'Ungültige Seitenantwort der X-Blockierliste',
    requestTimeout: 'Zeitüberschreitung bei X-Anfrage; Ergebnis unbestätigt',
  },
  ru: {
    notLoggedIn: 'В этой вкладке не выполнен вход в X',
    accountMismatch: 'Активный аккаунт X изменился; операция остановлена',
    invalidHandle: 'Некорректный формат @handle',
    sessionIncomplete: 'Сессия X неполная; обновите страницу или войдите снова',
    unconfirmedTarget: 'Целевой UID или текущий аккаунт не подтверждён',
    invalidCursor: 'Некорректный курсор пагинации',
    handleNotFound: (h) => `@${h} не найден в X; проверьте написание или введите числовой UID`,
    httpStatus: (s) => `X вернул HTTP ${s}`,
    requestFailed: 'X не смог выполнить запрос; проверьте вход в аккаунт',
    accountSwitched: 'Аккаунт X переключён; результат не подтверждён',
    blockUnconfirmed: 'X не подтвердил блокировку; результат не подтверждён',
    muteUnconfirmed: 'X не подтвердил игнорирование; результат не подтверждён',
    invalidBlockPage: 'Некорректный ответ пагинации чёрного списка X',
    requestTimeout: 'Время ожидания ответа X истекло; результат не подтверждён',
  },
};

export function getBridgeMessages(locale: SupportedLocale): BridgeMessages {
  return Object.prototype.hasOwnProperty.call(BRIDGE_MESSAGES, locale)
    ? BRIDGE_MESSAGES[locale]
    : BRIDGE_MESSAGES.en;
}

const ACCOUNT_NOTE_PRESET_DICT: Record<
  SupportedLocale,
  Record<AccountNotePresetId, string>
> = {
  en: {
    gem: '💎 High-Signal',
    clown: '🤡 Contrarian',
    ai_matrix: '🤖 AI Matrix',
    marketing: '📢 Clickbait',
    watch: '👀 Watchlist',
    custom: '🏷️ Custom Tag',
  },
  'zh-CN': {
    gem: '💎 优质信源',
    clown: '🤡 乐子/反向指标',
    ai_matrix: '🤖 AI矩阵',
    marketing: '📢 营销洗稿',
    watch: '👀 待观察',
    custom: '🏷️ 自定义标签',
  },
  'zh-TW': {
    gem: '💎 優質信源',
    clown: '🤡 樂子/反向指標',
    ai_matrix: '🤖 AI矩陣',
    marketing: '📢 行銷洗稿',
    watch: '👀 待觀察',
    custom: '🏷️ 自訂標籤',
  },
  ja: {
    gem: '💎 良質情報源',
    clown: '🤡 逆神/ネタ',
    ai_matrix: '🤖 AI量産網',
    marketing: '📢 煽りまとめ',
    watch: '👀 要観察',
    custom: '🏷️ カスタム',
  },
  ko: {
    gem: '💎 알짜 정보원',
    clown: '🤡 인간지표/어그로',
    ai_matrix: '🤖 AI 매트릭스',
    marketing: '📢 렉카/짜깁기',
    watch: '👀 관찰 대상',
    custom: '🏷️ 사용자 태그',
  },
  es: {
    gem: '💎 Fuente clave',
    clown: '🤡 Contrarian',
    ai_matrix: '🤖 Red de IA',
    marketing: '📢 Clickbait',
    watch: '👀 En observación',
    custom: '🏷️ Personalizado',
  },
  pt: {
    gem: '💎 Fonte confiável',
    clown: '🤡 Pé-frio / Meme',
    ai_matrix: '🤖 Rede de IA',
    marketing: '📢 Caça-cliques',
    watch: '👀 Em observação',
    custom: '🏷️ Personalizado',
  },
  fr: {
    gem: '💎 Source fiable',
    clown: '🤡 Contre-indicateur',
    ai_matrix: '🤖 Ferme IA',
    marketing: '📢 Piège à clics',
    watch: '👀 À surveiller',
    custom: '🏷️ Personnalisé',
  },
  de: {
    gem: '💎 Top-Quelle',
    clown: '🤡 Kontraindikator',
    ai_matrix: '🤖 KI-Netzwerk',
    marketing: '📢 Clickbait',
    watch: '👀 Beobachten',
    custom: '🏷️ Eigener Tag',
  },
  ru: {
    gem: '💎 Ценный источник',
    clown: '🤡 Антииндикатор',
    ai_matrix: '🤖 ИИ-сетка',
    marketing: '📢 Кликбейт',
    watch: '👀 На заметке',
    custom: '🏷️ Свой тег',
  },
};

export function getAccountNotePresetLabels(
  locale: SupportedLocale
): Record<AccountNotePresetId, string> {
  return Object.prototype.hasOwnProperty.call(ACCOUNT_NOTE_PRESET_DICT, locale)
    ? ACCOUNT_NOTE_PRESET_DICT[locale]
    : ACCOUNT_NOTE_PRESET_DICT.en;
}

export interface XRayMessages {
  highListed: (count: number) => string;
  veteranYears: (years: string) => string;
  youngDays: (days: number) => string;
  renamedFrom: (oldHandle: string) => string;
  hyperPoster: (daily: number) => string;
  mutualFarm: (following: number, followers: number) => string;
  bluePaid: string;
  orgBusiness: string;
  orgGovernment: string;
  parodyDeclared: (kind: ParodyDeclarationLabel) => string;
  affiliatedTo: (org: string) => string;
  impersonating: (handle: string) => string;
}

const XRAY_MESSAGES_DICT: Record<SupportedLocale, XRayMessages> = {
  en: {
    highListed: (c) => `In ${c} Lists`,
    veteranYears: (y) => `${y}y veteran`,
    youngDays: (d) => `New (${d}d)`,
    renamedFrom: (h) => `Was @${h}`,
    hyperPoster: (r) => `${r}/day poster`,
    mutualFarm: (fg, fl) => `Follow-back farm (${fg}/${fl})`,
    bluePaid: 'Personal Blue',
    orgBusiness: 'Verified Business',
    orgGovernment: 'Gov / Institution',
    parodyDeclared: (k) => `Declared ${k}`,
    affiliatedTo: (o) => `Affiliated: ${o}`,
    impersonating: (h) => `Suspected clone of @${h}`,
  },
  'zh-CN': {
    highListed: (c) => `被 ${c} 个列表收录`,
    veteranYears: (y) => `${y} 年老号`,
    youngDays: (d) => `${d} 天新号`,
    renamedFrom: (h) => `曾用 @${h}`,
    hyperPoster: (r) => `日均 ${r} 贴高频`,
    mutualFarm: (fg, fl) => `互粉养号特征 (${fg}/${fl})`,
    bluePaid: '个人付费蓝标',
    orgBusiness: '企业金标认证',
    orgGovernment: '政府/机构灰标',
    parodyDeclared: (k) =>
      k === 'Parody' ? '官方恶搞声明' : k === 'Fan' ? '粉丝号声明' : '评论号声明',
    affiliatedTo: (o) => `官方关联：${o}`,
    impersonating: (h) => `疑似高仿 @${h}`,
  },
  'zh-TW': {
    highListed: (c) => `被 ${c} 個列表收錄`,
    veteranYears: (y) => `${y} 年老號`,
    youngDays: (d) => `${d} 天新號`,
    renamedFrom: (h) => `曾用 @${h}`,
    hyperPoster: (r) => `日均 ${r} 貼高頻`,
    mutualFarm: (fg, fl) => `互追養號特徵 (${fg}/${fl})`,
    bluePaid: '個人付費藍標',
    orgBusiness: '企業金標認證',
    orgGovernment: '政府/機構灰標',
    parodyDeclared: (k) =>
      k === 'Parody' ? '官方惡搞聲明' : k === 'Fan' ? '粉絲號聲明' : '評論號聲明',
    affiliatedTo: (o) => `官方關聯：${o}`,
    impersonating: (h) => `疑似高仿 @${h}`,
  },
  ja: {
    highListed: (c) => `リスト登録 ${c}`,
    veteranYears: (y) => `歴${y}年`,
    youngDays: (d) => `新規(${d}日)`,
    renamedFrom: (h) => `旧 @${h}`,
    hyperPoster: (r) => `日平均 ${r} 件`,
    mutualFarm: (fg, fl) => `相互フォロー型 (${fg}/${fl})`,
    bluePaid: '個人課金Blue',
    orgBusiness: '企業金バッジ',
    orgGovernment: '公的機関グレー',
    parodyDeclared: (k) => `${k}明記`,
    affiliatedTo: (o) => `提携: ${o}`,
    impersonating: (h) => `@${h} の偽物疑い`,
  },
  ko: {
    highListed: (c) => `리스트 ${c}회 등재`,
    veteranYears: (y) => `${y}년차 계정`,
    youngDays: (d) => `신규(${d}일)`,
    renamedFrom: (h) => `이전 @${h}`,
    hyperPoster: (r) => `일평균 ${r}건`,
    mutualFarm: (fg, fl) => `맞팔 매트릭스 (${fg}/${fl})`,
    bluePaid: '개인 유료 블루',
    orgBusiness: '기업 골드 인증',
    orgGovernment: '기관 그레이 인증',
    parodyDeclared: (k) => `${k} 명시`,
    affiliatedTo: (o) => `소속: ${o}`,
    impersonating: (h) => `@${h} 사칭 의심`,
  },
  es: {
    highListed: (c) => `En ${c} listas`,
    veteranYears: (y) => `Veterana (${y}a)`,
    youngDays: (d) => `Nueva (${d}d)`,
    renamedFrom: (h) => `Antes @${h}`,
    hyperPoster: (r) => `${r} posts/día`,
    mutualFarm: (fg, fl) => `Patrón F4F (${fg}/${fl})`,
    bluePaid: 'Blue personal',
    orgBusiness: 'Empresa verificada',
    orgGovernment: 'Institución oficial',
    parodyDeclared: (k) => `Declarada ${k}`,
    affiliatedTo: (o) => `Afiliada: ${o}`,
    impersonating: (h) => `Posible clon de @${h}`,
  },
  pt: {
    highListed: (c) => `Em ${c} listas`,
    veteranYears: (y) => `Veterana (${y}a)`,
    youngDays: (d) => `Nova (${d}d)`,
    renamedFrom: (h) => `Era @${h}`,
    hyperPoster: (r) => `${r} posts/dia`,
    mutualFarm: (fg, fl) => `Padrão SDV (${fg}/${fl})`,
    bluePaid: 'Blue pessoal',
    orgBusiness: 'Empresa verificada',
    orgGovernment: 'Órgão oficial',
    parodyDeclared: (k) => `Declarada ${k}`,
    affiliatedTo: (o) => `Afiliada: ${o}`,
    impersonating: (h) => `Possível clone de @${h}`,
  },
  fr: {
    highListed: (c) => `Dans ${c} listes`,
    veteranYears: (y) => `Ancien (${y} ans)`,
    youngDays: (d) => `Récent (${d}j)`,
    renamedFrom: (h) => `Ex-@${h}`,
    hyperPoster: (r) => `${r} posts/j`,
    mutualFarm: (fg, fl) => `Profil F4F (${fg}/${fl})`,
    bluePaid: 'Blue personnel',
    orgBusiness: 'Entreprise certifiée',
    orgGovernment: 'Institution officielle',
    parodyDeclared: (k) => `Déclaré ${k}`,
    affiliatedTo: (o) => `Affilié : ${o}`,
    impersonating: (h) => `Clone suspect de @${h}`,
  },
  de: {
    highListed: (c) => `In ${c} Listen`,
    veteranYears: (y) => `${y}J aktiv`,
    youngDays: (d) => `Neu (${d}T)`,
    renamedFrom: (h) => `Zuvor @${h}`,
    hyperPoster: (r) => `${r} Posts/Tag`,
    mutualFarm: (fg, fl) => `F4F-Muster (${fg}/${fl})`,
    bluePaid: 'Privat-Blue',
    orgBusiness: 'Verifiziertes Unternehmen',
    orgGovernment: 'Behörde / Institution',
    parodyDeclared: (k) => `Deklariert: ${k}`,
    affiliatedTo: (o) => `Verbunden: ${o}`,
    impersonating: (h) => `Klon-Verdacht (@${h})`,
  },
  ru: {
    highListed: (c) => `В ${c} списках`,
    veteranYears: (y) => `${y} г. в X`,
    youngDays: (d) => `Новый (${d}д)`,
    renamedFrom: (h) => `Бывш. @${h}`,
    hyperPoster: (r) => `${r} пост./день`,
    mutualFarm: (fg, fl) => `Массфолловинг (${fg}/${fl})`,
    bluePaid: 'Личный Blue',
    orgBusiness: 'Бизнес-аккаунт',
    orgGovernment: 'Госорганизация',
    parodyDeclared: (k) => `Пометка ${k}`,
    affiliatedTo: (o) => `Связан с ${o}`,
    impersonating: (h) => `Похож на клон @${h}`,
  },
};

export function getXRayMessages(locale: SupportedLocale): XRayMessages {
  return Object.prototype.hasOwnProperty.call(XRAY_MESSAGES_DICT, locale)
    ? XRAY_MESSAGES_DICT[locale]
    : XRAY_MESSAGES_DICT.en;
}

export interface PostXRayMessages {
  justNow: string;
  perMin: (val: string) => string;
  perHour: (val: string) => string;
  velocityLabel: (val: string) => string;
  reachLabel: (val: string) => string;
  saveLabel: (val: string) => string;
  earlyBreakout: (ratio: string) => string;
  bookmarkGem: (pct: string) => string;
  lowReplyViral: (replies: number) => string;
  communityNote: string;
  sniperReply: (sec: string) => string;
  lateCopypasta: (handle: string, delta: string) => string;
  rageBait: string;
  hollowLikes: string;
  affiliateLink: string;
  replyRestricted: (kind: ReplyRestrictionKind) => string;
  oldPost: (years: number) => string;
  quotedOldPost: (years: number) => string;
  editedPost: (count: number) => string;
  explainEarlyBreakout: (ageMin: number, ratio: string) => string;
  explainBookmarkGem: (saves: string, likes: string, pct: string) => string;
  explainLowReplyViral: (views: string, replies: number) => string;
  explainCommunityNote: (summary?: string) => string;
  explainHollowLikes: (likes: string, views: string, saves: string) => string;
  explainRageBait: (repliesAndQuotes: string, likes: string) => string;
  explainSniperReply: (sec: string) => string;
  explainAffiliateLink: (params: string) => string;
  explainReplyRestricted: (kind: ReplyRestrictionKind) => string;
  explainOldPost: (years: number, isQuoted: boolean) => string;
  explainLateCopypasta: (handle: string, delta: string) => string;
  explainEditedPost: (count: number, hasLinks: boolean) => string;
  deltaHours: (h: number) => string;
  deltaMinutes: (m: number) => string;
  replySniperReason: (sec: string) => string;
  replyCrossThreadReason: (handle?: string) => string;
  replyAiSlopReason: string;
  evidenceSniperSec: string;
  evidenceSniperMaxSec: string;
  evidenceCrossThreadOrigin: string;
  evidenceAiSlopSignal: string;
}

const POST_XRAY_MESSAGES_DICT: Record<SupportedLocale, PostXRayMessages> = {
  en: {
    justNow: 'Just now',
    perMin: (v) => `${v}/m`,
    perHour: (v) => `${v}/h`,
    velocityLabel: (v) =>
      v === 'Just now'
        ? v
        : v.replace('/m', ' views/m').replace('/h', ' views/h'),
    reachLabel: (v) => `${v} views/flw`,
    saveLabel: (v) => `${v} save/like`,
    earlyBreakout: (r) => `🚀 Rising Hit ${r}`,
    bookmarkGem: (p) => `💎 High-Save ${p}`,
    lowReplyViral: (r) =>
      `🎯 High views · ${r} ${r === 1 ? 'reply' : 'replies'}`,
    communityNote: '📝 Community Note',
    sniperReply: (s) => `⚡ ${s}s bot reply`,
    lateCopypasta: (h, d) => `📋 Duplicate · ${d} after @${h}`,
    rageBait: '🔥 High controversy',
    hollowLikes: '🫧 Skewed likes',
    affiliateLink: '💰 Affiliate link',
    replyRestricted: (k) =>
      k === 'mentioned'
        ? '🔒 Mentioned only'
        : k === 'subscribers'
          ? '🔒 Subscribers only'
          : k === 'verified'
            ? '🔒 Verified only'
            : '🔒 Replies limited',
    oldPost: (y) => `🕰️ ${y}y old post`,
    quotedOldPost: (y) => `🕰️ Quotes ${y}y old post`,
    editedPost: (c) => `✏️ Edited ${c}×`,
    explainEarlyBreakout: (m, r) =>
      `Published ${m}m ago and views already reached ${r} of followers`,
    explainBookmarkGem: (s, l, p) =>
      `${s} bookmarks vs ${l} likes (${p} save-to-like ratio)`,
    explainLowReplyViral: (v, r) =>
      `${v} views with open replies and only ${r} ${r === 1 ? 'reply' : 'replies'} so far`,
    explainCommunityNote: (summary) =>
      summary
        ? `Readers added context: ${summary}`
        : 'Readers added a Community Note to fact-check or add context to this post',
    explainHollowLikes: (l, v, s) =>
      `${l} likes on ${v} views with only ${s} bookmarks — abnormal like ratio`,
    explainRageBait: (rq, l) =>
      `${rq} replies/quotes vs ${l} likes — heavy debate or argument ratio`,
    explainSniperReply: (s) =>
      `Posted just ${s}s after the original post by a non-followed account`,
    explainAffiliateLink: (p) =>
      `External link carries referral/affiliate tracking (${p})`,
    explainReplyRestricted: () =>
      'Author restricted who can reply to this post',
    explainOldPost: (y, q) =>
      q
        ? `Quoting an older post from ${y}y ago — check context date`
        : `Originally published ${y}y ago, not recent news`,
    explainLateCopypasta: (h, d) =>
      `Text closely matches an earlier post by @${h} (${d} later)`,
    explainEditedPost: (c, hasLinks) =>
      hasLinks
        ? `Edited ${c}× and contains external links — check for swapped URLs`
        : `Post text was edited ${c}× after publishing`,
    deltaHours: (h) => `${h}h`,
    deltaMinutes: (m) => `${m}m`,
    replySniperReason: (s) => `Auto-sniper reply (${s}s after post)`,
    replyCrossThreadReason: (h) =>
      `Cross-thread copypasta reply${h ? ` (from @${h})` : ''}`,
    replyAiSlopReason: 'Templated AI-slop reply',
    evidenceSniperSec: 'Reply latency (s)',
    evidenceSniperMaxSec: 'Max bot latency (s)',
    evidenceCrossThreadOrigin: 'First seen on',
    evidenceAiSlopSignal: 'Matched AI pattern',
  },
  'zh-CN': {
    justNow: '刚刚',
    perMin: (v) => `${v}/分`,
    perHour: (v) => `${v}/时`,
    velocityLabel: (v) => (v === '刚刚' ? '刚刚发布' : `浏览 ${v}`),
    reachLabel: (v) => `浏览/粉 ${v}`,
    saveLabel: (v) => `收藏比 ${v}`,
    earlyBreakout: (r) => `🚀 潜力热帖 ${r}`,
    bookmarkGem: (p) => `💎 高藏干货 ${p}`,
    lowReplyViral: (r) => `🎯 高流低评 ${r}评`,
    communityNote: '📝 社区附注',
    sniperReply: (s) => `⚡ ${s}s 秒回脚本`,
    lateCopypasta: (h, d) => `📋 撞文案·晚于 @${h} ${d}`,
    rageBait: '🔥 高争议帖',
    hollowLikes: '🫧 疑似刷赞',
    affiliateLink: '💰 含返利码',
    replyRestricted: (k) =>
      k === 'mentioned'
        ? '🔒 仅提及可评'
        : k === 'subscribers'
          ? '🔒 仅订阅可评'
          : k === 'verified'
            ? '🔒 仅认证可评'
            : '🔒 楼主控评',
    oldPost: (y) => `🕰️ ${y}年前旧帖`,
    quotedOldPost: (y) => `🕰️ 引用${y}年前旧帖`,
    editedPost: (c) => `✏️ 已编辑 ${c} 次`,
    explainEarlyBreakout: (m, r) =>
      `发布仅 ${m} 分钟，浏览量已达作者粉丝数的 ${r}`,
    explainBookmarkGem: (s, l, p) =>
      `${l} 次点赞伴随 ${s} 次收藏（收藏 ÷ 点赞 = ${p}）`,
    explainLowReplyViral: (v, r) =>
      `${v} 浏览且未锁评，目前仅 ${r} 条评论，评论区清爽不拥挤`,
    explainCommunityNote: (summary) =>
      summary
        ? `读者补充了背景信息：${summary}`
        : '该帖带有 X 社区附注（事实核查 / 背景纠偏），已自动屏蔽高信号推荐',
    explainHollowLikes: (l, v, s) =>
      `${v} 浏览却有 ${l} 赞，但仅 ${s} 次收藏，疑似异常买赞刷量`,
    explainRageBait: (rq, l) =>
      `评论与引用合计 ${rq} 次，远超点赞数（${l}），争议较大易吵架`,
    explainSniperReply: (s) =>
      `原帖发出仅 ${s} 秒即抢沙发的非关注回复，疑似自动化脚本`,
    explainAffiliateLink: (p) =>
      `外链带有推广返佣追踪参数（${p}）`,
    explainReplyRestricted: () =>
      '作者限制了谁可以回复此帖，评论区并非完全开放',
    explainOldPost: (y, q) =>
      q
        ? `正在引用一条 ${y} 年前的陈年旧帖，请留意信息时效`
        : `此帖发布于 ${y} 年前，并非近期新动态`,
    explainLateCopypasta: (h, d) =>
      `正文与更早发布的 @${h} 高度雷同（晚发 ${d}）`,
    explainEditedPost: (c, hasLinks) =>
      hasLinks
        ? `发布后已编辑 ${c} 次且含外链，留意是否后续替换了推广链接`
        : `作者在发布后修改过正文 ${c} 次`,
    deltaHours: (h) => `${h}小时`,
    deltaMinutes: (m) => `${m}分钟`,
    replySniperReason: (s) => `评论区秒回脚本（原帖发出 ${s}s 内抢评）`,
    replyCrossThreadReason: (h) =>
      `跨帖复读水评${h ? `（照搬 @${h}）` : ''}`,
    replyAiSlopReason: '疑似 AI 模板水评',
    evidenceSniperSec: '抢评耗时(秒)',
    evidenceSniperMaxSec: '秒回阈值(秒)',
    evidenceCrossThreadOrigin: '首发来源',
    evidenceAiSlopSignal: '命中 AI 特征',
  },
  'zh-TW': {
    justNow: '剛剛',
    perMin: (v) => `${v}/分`,
    perHour: (v) => `${v}/時`,
    velocityLabel: (v) => (v === '剛剛' ? '剛剛發布' : `瀏覽 ${v}`),
    reachLabel: (v) => `瀏覽/粉 ${v}`,
    saveLabel: (v) => `收藏比 ${v}`,
    earlyBreakout: (r) => `🚀 潛力熱貼 ${r}`,
    bookmarkGem: (p) => `💎 高藏乾貨 ${p}`,
    lowReplyViral: (r) => `🎯 高流低評 ${r}評`,
    communityNote: '📝 社群備註',
    sniperReply: (s) => `⚡ ${s}s 秒回腳本`,
    lateCopypasta: (h, d) => `📋 撞文案·晚於 @${h} ${d}`,
    rageBait: '🔥 高爭議貼',
    hollowLikes: '🫧 疑似刷讚',
    affiliateLink: '💰 含返利碼',
    replyRestricted: (k) =>
      k === 'mentioned'
        ? '🔒 僅提及可評'
        : k === 'subscribers'
          ? '🔒 僅訂閱可評'
          : k === 'verified'
            ? '🔒 僅認證可評'
            : '🔒 樓主控評',
    oldPost: (y) => `🕰️ ${y}年前舊貼`,
    quotedOldPost: (y) => `🕰️ 引用${y}年前舊貼`,
    editedPost: (c) => `✏️ 已編輯 ${c} 次`,
    explainEarlyBreakout: (m, r) =>
      `發布僅 ${m} 分鐘，瀏覽量已達作者粉絲數的 ${r}`,
    explainBookmarkGem: (s, l, p) =>
      `${l} 次按讚伴隨 ${s} 次書籤收藏（收藏 ÷ 按讚 = ${p}）`,
    explainLowReplyViral: (v, r) =>
      `${v} 瀏覽且未鎖評，目前僅 ${r} 則留言，討論區清爽不擁擠`,
    explainCommunityNote: (summary) =>
      summary
        ? `讀者補充了背景資訊：${summary}`
        : '此貼文帶有 X 社群備註（事實查核 / 背景糾偏），已自動排除高訊號推薦',
    explainHollowLikes: (l, v, s) =>
      `${v} 瀏覽卻有 ${l} 讚，但僅 ${s} 次收藏，疑似異常刷讚`,
    explainRageBait: (rq, l) =>
      `留言與引用合計 ${rq} 次，遠超按讚數（${l}），爭議較大`,
    explainSniperReply: (s) =>
      `原貼發出僅 ${s} 秒即搶評的非追蹤帳號，疑似自動化腳本`,
    explainAffiliateLink: (p) =>
      `外部連結帶有推廣分潤追蹤參數（${p}）`,
    explainReplyRestricted: () =>
      '作者限制了誰可以回覆此貼文，留言區並非完全開放',
    explainOldPost: (y, q) =>
      q
        ? `正在引用一則 ${y} 年前的舊貼文，請留意資訊時效`
        : `此貼文發布於 ${y} 年前，並非近期新動態`,
    explainLateCopypasta: (h, d) =>
      `內文與更早發布的 @${h} 高度雷同（晚發 ${d}）`,
    explainEditedPost: (c, hasLinks) =>
      hasLinks
        ? `發布後已編輯 ${c} 次且含外部連結，留意是否後續替換連結`
        : `作者在發布後修改過內文 ${c} 次`,
    deltaHours: (h) => `${h}小時`,
    deltaMinutes: (m) => `${m}分鐘`,
    replySniperReason: (s) => `留言區秒回腳本（原貼發出 ${s}s 內搶評）`,
    replyCrossThreadReason: (h) =>
      `跨貼複讀灌水${h ? `（照搬 @${h}）` : ''}`,
    replyAiSlopReason: '疑似 AI 模板灌水留言',
    evidenceSniperSec: '搶評耗時(秒)',
    evidenceSniperMaxSec: '秒回門檻(秒)',
    evidenceCrossThreadOrigin: '首發來源',
    evidenceAiSlopSignal: '命中 AI 特徵',
  },
  ja: {
    justNow: 'たった今',
    perMin: (v) => `${v}/分`,
    perHour: (v) => `${v}/時`,
    velocityLabel: (v) => (v === 'たった今' ? v : `閲覧 ${v}`),
    reachLabel: (v) => `閲覧/フォロワー ${v}`,
    saveLabel: (v) => `保存比 ${v}`,
    earlyBreakout: (r) => `🚀 初動急伸 ${r}`,
    bookmarkGem: (p) => `💎 高保存良質 ${p}`,
    lowReplyViral: (r) => `🎯 高閲覧・返信${r}件`,
    communityNote: '📝 コミュニティノート',
    sniperReply: (s) => `⚡ ${s}秒自動リプ`,
    lateCopypasta: (h, d) => `📋 同文・@${h} より${d}後`,
    rageBait: '🔥 炎上・議論過多',
    hollowLikes: '🫧 不自然ないいね比',
    affiliateLink: '💰 紹介・アフィURL',
    replyRestricted: (k) =>
      k === 'mentioned'
        ? '🔒 メンション限定返信'
        : k === 'subscribers'
          ? '🔒 購読者限定返信'
          : k === 'verified'
            ? '🔒 認証済限定返信'
            : '🔒 返信制限あり',
    oldPost: (y) => `🕰️ ${y}年前の投稿`,
    quotedOldPost: (y) => `🕰️ ${y}年前の投稿を引用`,
    editedPost: (c) => `✏️ 編集 ${c} 回`,
    explainEarlyBreakout: (m, r) =>
      `投稿後${m}分で閲覧数がフォロワー数の${r}に到達`,
    explainBookmarkGem: (s, l, p) =>
      `いいね${l}件に対しブックマーク${s}件（保存/いいね比 ${p}）`,
    explainLowReplyViral: (v, r) =>
      `閲覧${v}・返信開放中で現在${r}件のみ（穏やかな返信欄）`,
    explainCommunityNote: (summary) =>
      summary
        ? `読者による背景情報: ${summary}`
        : 'コミュニティノート（事実確認・補足）が付与された投稿です',
    explainHollowLikes: (l, v, s) =>
      `閲覧${v}でいいね${l}件・保存${s}件のみ（不自然な比率）`,
    explainRageBait: (rq, l) =>
      `返信・引用計${rq}件がいいね${l}件を大きく上回る議論過多状態`,
    explainSniperReply: (s) =>
      `元ポスト投稿のわずか${s}秒後に送信された自動リプ疑い`,
    explainAffiliateLink: (p) =>
      `URLに紹介・アフィリエイト追跡パラメータ（${p}）を含む`,
    explainReplyRestricted: () =>
      '投稿者が返信できるアカウントを制限しています',
    explainOldPost: (y, q) =>
      q
        ? `${y}年前の過去ポストを引用中（時期にご注意）`
        : `${y}年前に投稿された過去のポストです`,
    explainLateCopypasta: (h, d) =>
      `@${h} の先行ポストと本文がほぼ同一（${d}遅れ）`,
    explainEditedPost: (c, hasLinks) =>
      hasLinks
        ? `公開後に${c}回編集され外部リンクを含みます`
        : `公開後に本文が${c}回編集されています`,
    deltaHours: (h) => `${h}時間`,
    deltaMinutes: (m) => `${m}分`,
    replySniperReason: (s) => `超高速自動リプボット（投稿後 ${s}秒）`,
    replyCrossThreadReason: (h) =>
      `スレッド横断コピペリプ${h ? ` (@${h} と同一)` : ''}`,
    replyAiSlopReason: 'AI テンプレート自動返信疑い',
    evidenceSniperSec: '返信までの秒数',
    evidenceSniperMaxSec: '自動判定上限(秒)',
    evidenceCrossThreadOrigin: '初出アカウント',
    evidenceAiSlopSignal: 'AI パターン',
  },
  ko: {
    justNow: '방금',
    perMin: (v) => `${v}/분`,
    perHour: (v) => `${v}/시`,
    velocityLabel: (v) => (v === '방금' ? v : `조회 ${v}`),
    reachLabel: (v) => `조회/팔로워 ${v}`,
    saveLabel: (v) => `저장비 ${v}`,
    earlyBreakout: (r) => `🚀 초기 급상승 ${r}`,
    bookmarkGem: (p) => `💎 고저장 알짜 ${p}`,
    lowReplyViral: (r) => `🎯 고조회·답글 ${r}개`,
    communityNote: '📝 커뮤니티 노트',
    sniperReply: (s) => `⚡ ${s}초 자동답글`,
    lateCopypasta: (h, d) => `📋 중복글·@${h} 보다 ${d} 늦음`,
    rageBait: '🔥 논쟁·어그로 주의',
    hollowLikes: '🫧 비정상 좋아요 비율',
    affiliateLink: '💰 레퍼럴·제휴 링크',
    replyRestricted: (k) =>
      k === 'mentioned'
        ? '🔒 멘션 대상만 답글'
        : k === 'subscribers'
          ? '🔒 구독자만 답글'
          : k === 'verified'
            ? '🔒 인증 계정만 답글'
            : '🔒 답글 제한됨',
    oldPost: (y) => `🕰️ ${y}년 전 게시물`,
    quotedOldPost: (y) => `🕰️ ${y}년 전 글 인용`,
    editedPost: (c) => `✏️ ${c}회 수정됨`,
    explainEarlyBreakout: (m, r) =>
      `게시 ${m}분 만에 조회수가 팔로워의 ${r}에 도달`,
    explainBookmarkGem: (s, l, p) =>
      `좋아요 ${l}개 대비 북마크 ${s}개 (저장 비율 ${p})`,
    explainLowReplyViral: (v, r) =>
      `조회 ${v}·답글 열림 상태에서 현재 답글 ${r}개뿐인 쾌적한 글`,
    explainCommunityNote: (summary) =>
      summary
        ? `독자 배경 설명: ${summary}`
        : '커뮤니티 노트(팩트체크/맥락 보완)가 추가된 게시물입니다',
    explainHollowLikes: (l, v, s) =>
      `조회 ${v}에 좋아요 ${l}개·북마크 ${s}개로 비정상 비율 의심`,
    explainRageBait: (rq, l) =>
      `답글·인용 합계(${rq})가 좋아요(${l})보다 훨씬 많은 논쟁 글`,
    explainSniperReply: (s) =>
      `원글 게시 불과 ${s}초 만에 달린 비팔로우 자동 답글 의심`,
    explainAffiliateLink: (p) =>
      `외부 링크에 레퍼럴·제휴 추적 파라미터(${p}) 포함`,
    explainReplyRestricted: () =>
      '작성자가 답글 작성 가능 대상을 제한했습니다',
    explainOldPost: (y, q) =>
      q
        ? `${y}년 전 과거 게시물을 인용 중입니다`
        : `${y}년 전에 작성된 예전 게시물입니다`,
    explainLateCopypasta: (h, d) =>
      `@${h} 계정의 선행 글과 본문이 거의 일치 (${d} 늦음)`,
    explainEditedPost: (c, hasLinks) =>
      hasLinks
        ? `게시 후 ${c}회 수정되었으며 외부 링크가 포함되어 있습니다`
        : `게시 후 본문이 ${c}회 수정되었습니다`,
    deltaHours: (h) => `${h}시간`,
    deltaMinutes: (m) => `${m}분`,
    replySniperReason: (s) => `초고속 자동 답글 봇 (원글 게시 ${s}초 만)`,
    replyCrossThreadReason: (h) =>
      `스레드 간 복붙 도배 답글${h ? ` (@${h})` : ''}`,
    replyAiSlopReason: 'AI 템플릿 스팸 답글 의심',
    evidenceSniperSec: '답글 소요(초)',
    evidenceSniperMaxSec: '초고속 기준(초)',
    evidenceCrossThreadOrigin: '최초 출처',
    evidenceAiSlopSignal: 'AI 패턴',
  },
  es: {
    justNow: 'Ahora',
    perMin: (v) => `${v}/m`,
    perHour: (v) => `${v}/h`,
    velocityLabel: (v) => (v === 'Ahora' ? v : `${v} vistas`),
    reachLabel: (v) => `${v} alcance`,
    saveLabel: (v) => `${v} guard./like`,
    earlyBreakout: (r) => `🚀 Despegue ${r}`,
    bookmarkGem: (p) => `💎 Alto guardado ${p}`,
    lowReplyViral: (r) => `🎯 Alto alcance · ${r} resp.`,
    communityNote: '📝 Nota de comunidad',
    sniperReply: (s) => `⚡ Bot en ${s}s`,
    lateCopypasta: (h, d) => `📋 Duplicado · ${d} tras @${h}`,
    rageBait: '🔥 Alta polémica',
    hollowLikes: '🫧 Likes atípicos',
    affiliateLink: '💰 Enlace afiliado',
    replyRestricted: () => '🔒 Respuestas limitadas',
    oldPost: (y) => `🕰️ Post de hace ${y}a`,
    quotedOldPost: (y) => `🕰️ Cita de hace ${y}a`,
    editedPost: (c) => `✏️ Editado ${c}×`,
    explainEarlyBreakout: (m, r) =>
      `Publicado hace ${m}m y ya supera ${r} los seguidores del autor`,
    explainBookmarkGem: (s, l, p) =>
      `${s} guardados frente a ${l} likes (${p} de ratio)`,
    explainLowReplyViral: (v, r) =>
      `${v} vistas con respuestas abiertas y solo ${r} respuestas`,
    explainCommunityNote: (summary) =>
      summary
        ? `Los lectores añadieron contexto: ${summary}`
        : 'Este post incluye una Nota de la Comunidad para verificar o añadir contexto',
    explainHollowLikes: (l, v, s) =>
      `${l} likes en ${v} vistas con solo ${s} guardados`,
    explainRageBait: (rq, l) =>
      `${rq} respuestas/citas frente a ${l} likes (alta discusión)`,
    explainSniperReply: (s) =>
      `Respuesta enviada solo ${s}s después del post original`,
    explainAffiliateLink: (p) =>
      `El enlace incluye parámetros de afiliado/referido (${p})`,
    explainReplyRestricted: () =>
      'El autor limitó quién puede responder a este post',
    explainOldPost: (y, q) =>
      q
        ? `Cita una publicación antigua de hace ${y} año(s)`
        : `Publicación original de hace ${y} año(s)`,
    explainLateCopypasta: (h, d) =>
      `Texto casi idéntico al publicado antes por @${h} (${d} después)`,
    explainEditedPost: (c, hasLinks) =>
      hasLinks
        ? `Editado ${c}× e incluye enlaces externos`
        : `Texto editado ${c}× tras su publicación`,
    deltaHours: (h) => `${h}h`,
    deltaMinutes: (m) => `${m}m`,
    replySniperReason: (s) => `Respuesta automática ultrarrápida (${s}s)`,
    replyCrossThreadReason: (h) =>
      `Copypasta entre hilos${h ? ` (de @${h})` : ''}`,
    replyAiSlopReason: 'Respuesta genérica de plantilla IA',
    evidenceSniperSec: 'Latencia (s)',
    evidenceSniperMaxSec: 'Umbral bot (s)',
    evidenceCrossThreadOrigin: 'Visto antes en',
    evidenceAiSlopSignal: 'Patrón IA',
  },
  pt: {
    justNow: 'Agora',
    perMin: (v) => `${v}/m`,
    perHour: (v) => `${v}/h`,
    velocityLabel: (v) => (v === 'Agora' ? v : `${v} views`),
    reachLabel: (v) => `${v} alcance`,
    saveLabel: (v) => `${v} salvos/like`,
    earlyBreakout: (r) => `🚀 Em alta ${r}`,
    bookmarkGem: (p) => `💎 Alto salvamento ${p}`,
    lowReplyViral: (r) => `🎯 Alto alcance · ${r} resp.`,
    communityNote: '📝 Nota da comunidade',
    sniperReply: (s) => `⚡ Bot em ${s}s`,
    lateCopypasta: (h, d) => `📋 Duplicado · ${d} após @${h}`,
    rageBait: '🔥 Alta polêmica',
    hollowLikes: '🫧 Curtidas atípicas',
    affiliateLink: '💰 Link afiliado',
    replyRestricted: () => '🔒 Respostas restritas',
    oldPost: (y) => `🕰️ Post de ${y}a atrás`,
    quotedOldPost: (y) => `🕰️ Cita post de ${y}a`,
    editedPost: (c) => `✏️ Editado ${c}×`,
    explainEarlyBreakout: (m, r) =>
      `Publicado há ${m}m e já alcançou ${r} dos seguidores`,
    explainBookmarkGem: (s, l, p) =>
      `${s} salvamentos para ${l} curtidas (proporção de ${p})`,
    explainLowReplyViral: (v, r) =>
      `${v} visualizações com respostas abertas e apenas ${r} respostas`,
    explainCommunityNote: (summary) =>
      summary
        ? `Leitores adicionaram contexto: ${summary}`
        : 'Este post tem uma Nota da Comunidade com verificação ou contexto extra',
    explainHollowLikes: (l, v, s) =>
      `${l} curtidas em ${v} views com apenas ${s} salvamentos`,
    explainRageBait: (rq, l) =>
      `${rq} respostas/citações contra ${l} curtidas (alta polêmica)`,
    explainSniperReply: (s) =>
      `Respondido apenas ${s}s após a publicação original`,
    explainAffiliateLink: (p) =>
      `O link contém parâmetros de indicação/afiliado (${p})`,
    explainReplyRestricted: () =>
      'O autor restringiu quem pode responder a este post',
    explainOldPost: (y, q) =>
      q
        ? `Citando um post antigo de ${y} ano(s) atrás`
        : `Publicado originalmente há ${y} ano(s)`,
    explainLateCopypasta: (h, d) =>
      `Texto quase idêntico ao post anterior de @${h} (${d} depois)`,
    explainEditedPost: (c, hasLinks) =>
      hasLinks
        ? `Editado ${c}× e contém links externos`
        : `Texto editado ${c}× após a publicação`,
    deltaHours: (h) => `${h}h`,
    deltaMinutes: (m) => `${m}m`,
    replySniperReason: (s) => `Resposta automática instantânea (${s}s)`,
    replyCrossThreadReason: (h) =>
      `Copypasta entre tópicos${h ? ` (de @${h})` : ''}`,
    replyAiSlopReason: 'Resposta genérica de modelo de IA',
    evidenceSniperSec: 'Latência (s)',
    evidenceSniperMaxSec: 'Limite bot (s)',
    evidenceCrossThreadOrigin: 'Origem anterior',
    evidenceAiSlopSignal: 'Padrão IA',
  },
  fr: {
    justNow: 'À l’instant',
    perMin: (v) => `${v}/m`,
    perHour: (v) => `${v}/h`,
    velocityLabel: (v) => (v === 'À l’instant' ? v : `${v} vues`),
    reachLabel: (v) => `${v} portée`,
    saveLabel: (v) => `${v} signets/like`,
    earlyBreakout: (r) => `🚀 Percée ${r}`,
    bookmarkGem: (p) => `💎 Fort signet ${p}`,
    lowReplyViral: (r) => `🎯 Fortes vues · ${r} rép.`,
    communityNote: '📝 Note de communauté',
    sniperReply: (s) => `⚡ Bot en ${s}s`,
    lateCopypasta: (h, d) => `📋 Doublon · ${d} après @${h}`,
    rageBait: '🔥 Forte polémique',
    hollowLikes: '🫧 Likes suspects',
    affiliateLink: '💰 Lien affilié',
    replyRestricted: () => '🔒 Réponses limitées',
    oldPost: (y) => `🕰️ Post de ${y} an(s)`,
    quotedOldPost: (y) => `🕰️ Cite un post de ${y}a`,
    editedPost: (c) => `✏️ Modifié ${c}×`,
    explainEarlyBreakout: (m, r) =>
      `Publié il y a ${m}m, les vues atteignent déjà ${r} des abonnés`,
    explainBookmarkGem: (s, l, p) =>
      `${s} signets pour ${l} likes (ratio de ${p})`,
    explainLowReplyViral: (v, r) =>
      `${v} vues avec réponses ouvertes et seulement ${r} réponses`,
    explainCommunityNote: (summary) =>
      summary
        ? `Contexte ajouté par les lecteurs : ${summary}`
        : 'Les lecteurs ont ajouté une Note de la communauté à ce post',
    explainHollowLikes: (l, v, s) =>
      `${l} likes sur ${v} vues mais seulement ${s} signets`,
    explainRageBait: (rq, l) =>
      `${rq} réponses/citations contre ${l} likes (forte controverse)`,
    explainSniperReply: (s) =>
      `Posté seulement ${s}s après la publication originale`,
    explainAffiliateLink: (p) =>
      `Lien externe contenant un paramètre d’affiliation (${p})`,
    explainReplyRestricted: () =>
      'L’auteur a restreint qui peut répondre à ce post',
    explainOldPost: (y, q) =>
      q
        ? `Cite une publication ancienne d’il y a ${y} an(s)`
        : `Publication originale datant d’il y a ${y} an(s)`,
    explainLateCopypasta: (h, d) =>
      `Texte quasi identique à celui publié plus tôt par @${h} (+${d})`,
    explainEditedPost: (c, hasLinks) =>
      hasLinks
        ? `Modifié ${c}× et contient des liens externes`
        : `Texte modifié ${c}× après publication`,
    deltaHours: (h) => `${h}h`,
    deltaMinutes: (m) => `${m}m`,
    replySniperReason: (s) => `Réponse bot instantanée (${s}s après post)`,
    replyCrossThreadReason: (h) =>
      `Copié-collé inter-fils${h ? ` (de @${h})` : ''}`,
    replyAiSlopReason: 'Réponse IA standardisée détectée',
    evidenceSniperSec: 'Délai réponse (s)',
    evidenceSniperMaxSec: 'Seuil bot (s)',
    evidenceCrossThreadOrigin: 'Vu d’abord chez',
    evidenceAiSlopSignal: 'Motif IA',
  },
  de: {
    justNow: 'Gerade eben',
    perMin: (v) => `${v}/Min`,
    perHour: (v) => `${v}/Std`,
    velocityLabel: (v) => (v === 'Gerade eben' ? v : `${v} Aufrufe`),
    reachLabel: (v) => `${v} Reichw.`,
    saveLabel: (v) => `${v} Lesez./Like`,
    earlyBreakout: (r) => `🚀 Ausbruch ${r}`,
    bookmarkGem: (p) => `💎 Hohe Lesez. ${p}`,
    lowReplyViral: (r) => `🎯 Viel Reichw. · ${r} Antw.`,
    communityNote: '📝 Community-Hinweis',
    sniperReply: (s) => `⚡ ${s}s Bot-Antwort`,
    lateCopypasta: (h, d) => `📋 Duplikat · ${d} nach @${h}`,
    rageBait: '🔥 Kontrovers',
    hollowLikes: '🫧 Auffällige Likes',
    affiliateLink: '💰 Affiliate-Link',
    replyRestricted: () => '🔒 Antworten begrenzt',
    oldPost: (y) => `🕰️ ${y}J alter Post`,
    quotedOldPost: (y) => `🕰️ Zitiert ${y}J alten Post`,
    editedPost: (c) => `✏️ ${c}× bearbeitet`,
    explainEarlyBreakout: (m, r) =>
      `Vor ${m} Min veröffentlicht, bereits ${r} der Follower erreicht`,
    explainBookmarkGem: (s, l, p) =>
      `${s} Lesezeichen bei ${l} Likes (${p} Speicherquote)`,
    explainLowReplyViral: (v, r) =>
      `${v} Aufrufe bei offenen Antworten und erst ${r} Antworten`,
    explainCommunityNote: (summary) =>
      summary
        ? `Leser-Kontext: ${summary}`
        : 'Leser haben diesem Post einen Community-Hinweis hinzugefügt',
    explainHollowLikes: (l, v, s) =>
      `${l} Likes bei ${v} Aufrufen, aber nur ${s} Lesezeichen`,
    explainRageBait: (rq, l) =>
      `${rq} Antworten/Zitate gegenüber ${l} Likes (hohe Kontroverse)`,
    explainSniperReply: (s) =>
      `Nur ${s}s nach dem Originalpost automatisch abgesetzt`,
    explainAffiliateLink: (p) =>
      `Externer Link enthält Affiliate-/Referral-Parameter (${p})`,
    explainReplyRestricted: () =>
      'Autor hat eingeschränkt, wer auf diesen Post antworten darf',
    explainOldPost: (y, q) =>
      q
        ? `Zitiert einen älteren Post von vor ${y} Jahr(en)`
        : `Ursprünglich vor ${y} Jahr(en) veröffentlicht`,
    explainLateCopypasta: (h, d) =>
      `Text nahezu identisch mit früherem Post von @${h} (${d} später)`,
    explainEditedPost: (c, hasLinks) =>
      hasLinks
        ? `${c}× bearbeitet und enthält externe Links`
        : `Nach Veröffentlichung ${c}× bearbeitet`,
    deltaHours: (h) => `${h}Std`,
    deltaMinutes: (m) => `${m}Min`,
    replySniperReason: (s) => `Sofortige Bot-Antwort (${s}s nach Post)`,
    replyCrossThreadReason: (h) =>
      `Thread-übergreifendes Copy-Paste${h ? ` (@${h})` : ''}`,
    replyAiSlopReason: 'Schablonenhafte KI-Antwort erkannt',
    evidenceSniperSec: 'Antwortzeit (s)',
    evidenceSniperMaxSec: 'Bot-Schwelle (s)',
    evidenceCrossThreadOrigin: 'Zuerst bei',
    evidenceAiSlopSignal: 'KI-Muster',
  },
  ru: {
    justNow: 'Только что',
    perMin: (v) => `${v}/мин`,
    perHour: (v) => `${v}/ч`,
    velocityLabel: (v) => (v === 'Только что' ? v : `${v} просм.`),
    reachLabel: (v) => `${v} охват`,
    saveLabel: (v) => `${v} закл./лайк`,
    earlyBreakout: (r) => `🚀 Взлёт ${r}`,
    bookmarkGem: (p) => `💎 Много закл. ${p}`,
    lowReplyViral: (r) => `🎯 Высокий охват · ${r} отв.`,
    communityNote: '📝 Заметка сообщества',
    sniperReply: (s) => `⚡ Бот за ${s}с`,
    lateCopypasta: (h, d) => `📋 Дубль · на ${d} позже @${h}`,
    rageBait: '🔥 Спорный пост',
    hollowLikes: '🫧 Накрутка лайков',
    affiliateLink: '💰 Реф-ссылка',
    replyRestricted: () => '🔒 Ответы ограничены',
    oldPost: (y) => `🕰️ Посту ${y} г.`,
    quotedOldPost: (y) => `🕰️ Цитата ${y}-летн. поста`,
    editedPost: (c) => `✏️ Изменён ${c}×`,
    explainEarlyBreakout: (m, r) =>
      `Опубликован ${m} мин назад, охват уже ${r} от числа подписчиков`,
    explainBookmarkGem: (s, l, p) =>
      `${s} закладок на ${l} лайков (доля сохранений ${p})`,
    explainLowReplyViral: (v, r) =>
      `${v} просмотров при открытых ответах и всего ${r} отв.`,
    explainCommunityNote: (summary) =>
      summary
        ? `Контекст читателей: ${summary}`
        : 'К этому посту добавлена Заметка сообщества (фактчек / контекст)',
    explainHollowLikes: (l, v, s) =>
      `${l} лайков на ${v} просмотров при всего ${s} закладках`,
    explainRageBait: (rq, l) =>
      `${rq} ответов/цитат против ${l} лайков (высокая спорность)`,
    explainSniperReply: (s) =>
      `Отправлен всего через ${s}с после выхода исходного поста`,
    explainAffiliateLink: (p) =>
      `Ссылка содержит реферальные/партнёрские метки (${p})`,
    explainReplyRestricted: () =>
      'Автор ограничил круг пользователей, которые могут ответить',
    explainOldPost: (y, q) =>
      q
        ? `Цитируется старый пост ${y}-летней давности`
        : `Пост опубликован ${y} г. назад`,
    explainLateCopypasta: (h, d) =>
      `Текст совпадает с более ранним постом @${h} (позже на ${d})`,
    explainEditedPost: (c, hasLinks) =>
      hasLinks
        ? `Изменён ${c}× и содержит внешние ссылки`
        : `Текст редактировался ${c}× после публикации`,
    deltaHours: (h) => `${h}ч`,
    deltaMinutes: (m) => `${m}м`,
    replySniperReason: (s) => `Мгновенный автоответ бота (${s}с)`,
    replyCrossThreadReason: (h) =>
      `Межтредовая копипаста${h ? ` (от @${h})` : ''}`,
    replyAiSlopReason: 'Шаблонный ИИ-ответ',
    evidenceSniperSec: 'Задержка ответа (с)',
    evidenceSniperMaxSec: 'Порог бота (с)',
    evidenceCrossThreadOrigin: 'Первоисточник',
    evidenceAiSlopSignal: 'ИИ-шаблон',
  },
};

export function getPostXRayMessages(locale: SupportedLocale): PostXRayMessages {
  return Object.prototype.hasOwnProperty.call(POST_XRAY_MESSAGES_DICT, locale)
    ? POST_XRAY_MESSAGES_DICT[locale]
    : POST_XRAY_MESSAGES_DICT.en;
}
