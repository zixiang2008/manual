import { recentPlaces } from './recent-places.js?v=39';
import { googlePhotoSource, isGoogleMapsPage } from './google-photo.js?v=52';
import { matchesPlaceQuery } from './place-search.js?v=52';
import { recommendationBatch } from './home-recommendations.js?v=52';

let watchingPlaces = false;
let refreshingPlaces = false;
let placesRevision = '';
let recentSignature = '';
let recentLimit = 10;
const recommendationRounds = new Map();

function renderRecentPlaces() {
  const recent = recentPlaces(data.items);
  $('#recentPlaceCount').textContent = recent.length;
  const visible = recent.slice(0, recentLimit);
  const markup = visible.map(item =>
    `<button type="button" data-open-place="${esc(item.id)}"><span>新增</span> ${esc(item.linkName || item.name || item.title)}</button>`
  ).join('') || '<p class="muted">最近 30 天暂无新增地点</p>';
  if (markup !== recentSignature) {
    recentSignature = markup;
    $('#recentPlaceList').innerHTML = markup;
  }
  const toggle = $('#recentPlacesToggle');
  toggle.hidden = recent.length <= recentLimit;
  toggle.textContent = `点更多 · 还有 ${Math.max(0, recent.length - recentLimit)} 个`;
  toggle.onclick = () => {
    const firstNew = visible.length;
    recentLimit += 10;
    renderRecentPlaces();
    $('#recentPlaceList').children[firstNew]?.focus();
  };
}

function showRecommendations(theme) {
  if (!data) return;
  const round = recommendationRounds.get(theme) || 0;
  const items = recommendationBatch(data.items, theme, round);
  recommendationRounds.set(theme, round + 1);
  document.querySelectorAll('[data-recommend]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.recommend === theme)));
  $('#recommendationList').innerHTML = items.map(item =>
    `<button type="button" data-open-place="${esc(item.id)}">${esc(item.linkName || item.name || item.title)}</button>`
  ).join('');
  $('#recommendationHint').textContent = items.length === 5
    ? '点地点看详情，再点上方选项换一组。'
    : items.length ? `收藏中有 ${items.length} 个相关地点。` : '收藏中暂无相关地点。';
}

document.querySelector('.home-choices').onclick = event => {
  const button = event.target.closest('[data-recommend]');
  if (button) showRecommendations(button.dataset.recommend);
};
document.querySelector('#recentPlaces').ontoggle = event => {
  if (!event.currentTarget.open && recentLimit !== 10 && data) {
    recentLimit = 10;
    renderRecentPlaces();
  }
};

function watchPlaces() {
  if (watchingPlaces) return;
  watchingPlaces = true;
  const refresh = async () => {
    if (document.hidden || !data || refreshingPlaces) return;
    const previous = data;
    refreshingPlaces = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const headers = placesRevision ? { 'If-None-Match': placesRevision } : {};
      const response = await fetch('/api/places', { cache: 'no-store', headers, signal: controller.signal });
      if (response.status === 304) return renderRecentPlaces();
      if (!response.ok) return;
      const next = await response.json();
      if (data !== previous) return;
      const revision = response.headers.get('etag') || '';
      if (!placesRevision && JSON.stringify(next) === JSON.stringify(previous)) {
        placesRevision = revision;
        return renderRecentPlaces();
      }
      placesRevision = revision;
      data = next;
      if (JSON.stringify(previous.categories) !== JSON.stringify(next.categories)) {
        renderCategories();
        renderGuideControls();
      }
      render();
    } catch {
      renderRecentPlaces();
    } finally { clearTimeout(timeout); refreshingPlaces = false; }
  };
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('focus', refresh);
  window.addEventListener('online', refresh);
  setInterval(refresh, 5000);
  refresh();
}
let selectedPlaceTag = '';
let data = null, currentUser = null, active = '全部', nearbyMode = false, userLocation = null, nearbyRadiusKm = 3;
let guideMode = 'overview', guideAnchor = null, guideCategory = '', guideAutoDone = false, guideDecor = [];
const $ = selector => document.querySelector(selector);
const esc = value => String(value || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rememberedKey = 'cm-remembered-users-v1';
let globeMap = null, globeReady = false, selectedPlaceId = null, globeMarkers = [], autoTourTimer = null, autoTourDelay = null, autoTourIndex = 0, autoTourEnabled = false;
let viewMode = localStorage.getItem('cm-view-mode') === 'globe' ? 'globe' : 'list';
let language = ['zh', 'en', 'ja', 'th'].includes(localStorage.getItem('cm-language')) ? localStorage.getItem('cm-language') : 'zh';
const themeKey = 'cm-theme-v1', themes = ['paper', 'forest', 'ocean', 'sunset'];
let theme = themes.includes(localStorage.getItem(themeKey)) ? localStorage.getItem(themeKey) : 'paper';
function applyTheme(next) { theme = themes.includes(next) ? next : 'paper'; document.documentElement.dataset.theme = theme; localStorage.setItem(themeKey, theme); const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = { paper: '#173f36', forest: '#101d19', ocean: '#166887', sunset: '#9c4b2c' }[theme]; document.querySelectorAll('[data-theme-option]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.themeOption === theme))); }
const messages = {
  zh: { appName:'清迈生活手册',loginLead:'咖啡、餐厅、活动与那些值得再去的地方。',language:'语言',login:'登录',register:'注册',yourName:'你的名字',nameLoginHint:'选择或输入注册时使用的名字',nameExample:'例如 Elvis',pin4:'4 位 PIN',pinHint:'每次登录时输入这四位码即可',enterGuide:'进入手册',nameRegisterHint:'以后登录时使用，2–24 个字符',registerNameExample:'例如 小明',setPin:'设置 4 位 PIN',accessCode:'授权码',codeHint:'由手册管理员提供',codePlaceholder:'输入授权码',registerEnter:'注册并进入',todayWhere:'今天，去哪里？',adminConsole:'管理后台',logout:'退出登录',searchPlaceholder:'搜地点、区域、菜系、备注…',nearby:'附近有什么',range:'范围',nearbyHint:'授权定位后，按距离查看收藏',locating:'正在获取你的位置…',locationUnsupported:'此浏览器不支持定位',locationDenied:'需要允许定位，才能查看附近地点',locationFailed:'暂时无法获取位置',coordinatesMissing:'地点尚未补全坐标，请管理员配置地图服务',nearbyCount:'{range}内 {count} 个地点，可继续选择分类',qNimman:'宁曼附近',qHome:'家附近',qSunset:'看落日',qRiver:'去河边',qNight:'晚间营业',savedPlaces:'个收藏地点',globeMode:'地球模式',listMode:'列表模式',mapTitle:'清迈有趣推荐By财绅',autoTour:'自动轮播',paused:'已暂停',fullscreen:'全屏地图',exitFullscreen:'退出全屏',empty:'没有找到匹配地点，换个关键词试试。',all:'全部',updated:'更新',remembered:'选择登录过的名字',otherName:'使用其他名字…',distanceHint:'开启“附近有什么”后显示距离',distanceM:'距你 {n} 米',distanceKm:'距你 {n} 公里',openNow:'立即打开 →',viewDetail:'查看详情 →',fullGuide:'进入查看完整手册',adminTitle:'手册管理',users:'用户',accounts:'个账户',lastLogin:'最近登录',never:'暂无',allow:'允许使用',restrict:'限制外链',disabled:'停用',role:'权限',member:'普通用户',administrator:'管理员',codes:'注册授权码',codeAdminHint:'可查看、复制和停用仍有效的授权码',labelPlaceholder:'备注，例如 Kayla 的朋友',zhCode:'中文易记',enCode:'6 位英文',uses:'可用次数',generate:'生成授权码',used:'已用',remaining:'剩余',available:'可用',stopped:'已停用',legacyCode:'历史授权码无法显示',copyInvite:'复制邀请',copied:'已复制',statusUpdated:'用户状态已更新',revoke:'停用并清零',activity:'最近活动',activityHint:'登录、注册与管理操作',newCode:'新授权码',copy:'复制',copyNow:'授权码已安全保存，可随时从后台再次复制。',grantAdmin:'设为管理员',removeAdmin:'取消管理员',confirmRevoke:'停用这个授权码并清零所有剩余次数？已经注册的用户不会受影响。',inviteZh:'清迈生活手册\n网址：{url}\n授权码：{code}\n打开网址后请选择“注册”，填写名字和四位 PIN，再输入此授权码。',inviteEn:'Chiang Mai Life Guide\nWebsite: {url}\nAccess code: {code}\nOpen the website, choose “Register”, enter your name and a 4-digit PIN, then use this access code.'},
  en: { appName:'Chiang Mai Life Guide',loginLead:'Coffee, food, activities, and places worth returning to.',language:'Language',login:'Log in',register:'Register',yourName:'Your name',nameLoginHint:'Choose or enter the name used at registration',nameExample:'e.g. Elvis',pin4:'4-digit PIN',pinHint:'Enter these four digits each time you log in',enterGuide:'Open guide',nameRegisterHint:'Use this to log in later, 2–24 characters',registerNameExample:'e.g. Alex',setPin:'Set a 4-digit PIN',accessCode:'Access code',codeHint:'Provided by the guide administrator',codePlaceholder:'Enter access code',registerEnter:'Register and enter',todayWhere:'Where to today?',adminConsole:'Admin console',logout:'Log out',searchPlaceholder:'Search places, areas, cuisine, notes…',nearby:'What’s nearby',range:'Range',nearbyHint:'Allow location to browse saved places by distance',qNimman:'Near Nimman',qHome:'Near home',qSunset:'Sunset',qRiver:'Riverside',qNight:'Open late',savedPlaces:'saved places',globeMode:'Globe',listMode:'List',mapTitle:'Chiang Mai picks by Caishen',autoTour:'Auto tour',paused:'Paused',fullscreen:'Full screen',exitFullscreen:'Exit full screen',empty:'No matching places. Try another keyword.',all:'All',updated:'Updated',remembered:'Choose a previous name',otherName:'Use another name…',distanceHint:'Turn on “What’s nearby” to see distance',distanceM:'{n} m away',distanceKm:'{n} km away',openNow:'Open now →',viewDetail:'View details →',fullGuide:'Open the full guide',adminTitle:'Guide administration',users:'Users',accounts:'accounts',lastLogin:'Last login',never:'Never',allow:'Allowed',restrict:'Links restricted',disabled:'Disabled',role:'Role',member:'Member',administrator:'Administrator',codes:'Registration codes',codeAdminHint:'View, copy, or revoke codes that can still be used',labelPlaceholder:'Note, e.g. Kayla’s friend',zhCode:'Memorable Chinese',enCode:'6-letter English',uses:'Uses',generate:'Generate code',used:'Used',remaining:'Remaining',available:'Available',stopped:'Revoked',legacyCode:'Legacy code cannot be displayed',copyInvite:'Copy invitation',copied:'Copied',revoke:'Revoke and clear',activity:'Recent activity',activityHint:'Login, registration, and admin actions',newCode:'New access code',copy:'Copy',copyNow:'The access code is stored securely and can be copied again here.',grantAdmin:'Make administrator',removeAdmin:'Remove administrator',confirmRevoke:'Revoke this code and clear all remaining uses? Existing users will not be affected.',inviteZh:'清迈生活手册\n网址：{url}\n授权码：{code}\n打开网址后请选择“注册”，填写名字和四位 PIN，再输入此授权码。',inviteEn:'Chiang Mai Life Guide\nWebsite: {url}\nAccess code: {code}\nOpen the website, choose “Register”, enter your name and a 4-digit PIN, then use this access code.'},
  th: { appName:'คู่มือชีวิตเชียงใหม่',loginLead:'กาแฟ ร้านอาหาร กิจกรรม และสถานที่ที่ควรกลับไปอีก',language:'ภาษา',login:'เข้าสู่ระบบ',register:'สมัครสมาชิก',yourName:'ชื่อของคุณ',nameLoginHint:'เลือกหรือกรอกชื่อที่ใช้สมัคร',nameExample:'เช่น Elvis',pin4:'PIN 4 หลัก',pinHint:'กรอกเลขสี่หลักนี้ทุกครั้งที่เข้าสู่ระบบ',enterGuide:'เปิดคู่มือ',nameRegisterHint:'ใช้เข้าสู่ระบบภายหลัง 2–24 ตัวอักษร',registerNameExample:'เช่น มิน',setPin:'ตั้ง PIN 4 หลัก',accessCode:'รหัสเชิญ',codeHint:'รับจากผู้ดูแลคู่มือ',codePlaceholder:'กรอกรหัสเชิญ',registerEnter:'สมัครและเข้าสู่คู่มือ',todayWhere:'วันนี้ไปไหนดี?',adminConsole:'จัดการระบบ',logout:'ออกจากระบบ',searchPlaceholder:'ค้นหาสถานที่ ย่าน อาหาร หรือบันทึก…',nearby:'มีอะไรใกล้ฉัน',range:'ระยะ',nearbyHint:'อนุญาตตำแหน่งเพื่อดูสถานที่ตามระยะทาง',qNimman:'ใกล้นิมมาน',qHome:'ใกล้บ้าน',qSunset:'ชมพระอาทิตย์ตก',qRiver:'ริมแม่น้ำ',qNight:'เปิดดึก',savedPlaces:'สถานที่ที่บันทึก',globeMode:'ลูกโลก',listMode:'รายการ',mapTitle:'ที่น่าสนใจในเชียงใหม่ โดย Caishen',autoTour:'แสดงอัตโนมัติ',paused:'หยุดชั่วคราว',fullscreen:'เต็มจอ',exitFullscreen:'ออกจากเต็มจอ',empty:'ไม่พบสถานที่ ลองคำค้นอื่น',all:'ทั้งหมด',updated:'อัปเดต',remembered:'เลือกชื่อที่เคยใช้',otherName:'ใช้ชื่ออื่น…',distanceHint:'เปิด “มีอะไรใกล้ฉัน” เพื่อดูระยะทาง',distanceM:'ห่าง {n} เมตร',distanceKm:'ห่าง {n} กม.',openNow:'เปิดเลย →',viewDetail:'ดูรายละเอียด →',fullGuide:'เปิดคู่มือฉบับเต็ม',adminTitle:'จัดการคู่มือ',users:'ผู้ใช้',accounts:'บัญชี',lastLogin:'เข้าสู่ระบบล่าสุด',never:'ยังไม่เคย',allow:'ใช้งานได้',restrict:'จำกัดลิงก์',disabled:'ปิดใช้งาน',role:'สิทธิ์',member:'สมาชิก',administrator:'ผู้ดูแล',codes:'รหัสสมัครสมาชิก',codeAdminHint:'ดู คัดลอก หรือยกเลิกรหัสที่ยังใช้ได้',labelPlaceholder:'หมายเหตุ เช่น เพื่อนของ Kayla',zhCode:'ภาษาจีนจำง่าย',enCode:'อังกฤษ 6 ตัว',uses:'จำนวนครั้ง',generate:'สร้างรหัส',used:'ใช้แล้ว',remaining:'เหลือ',available:'ใช้ได้',stopped:'ยกเลิกแล้ว',legacyCode:'ไม่สามารถแสดงรหัสเดิมได้',copyInvite:'คัดลอกคำเชิญ',copied:'คัดลอกแล้ว',revoke:'ยกเลิกและล้าง',activity:'กิจกรรมล่าสุด',activityHint:'การเข้าสู่ระบบ สมัคร และจัดการ',newCode:'รหัสใหม่',copy:'คัดลอก',copyNow:'รหัสถูกเก็บไว้อย่างปลอดภัยและคัดลอกซ้ำได้ที่นี่',grantAdmin:'ตั้งเป็นผู้ดูแล',removeAdmin:'ยกเลิกผู้ดูแล',confirmRevoke:'ยกเลิกรหัสนี้และล้างจำนวนครั้งที่เหลือหรือไม่? ผู้ใช้เดิมจะไม่ถูกกระทบ',inviteZh:'清迈生活手册\n网址：{url}\n授权码：{code}\n打开网址后请选择“注册”，填写名字和四位 PIN，再输入此授权码。',inviteEn:'Chiang Mai Life Guide\nWebsite: {url}\nAccess code: {code}\nOpen the website, choose “Register”, enter your name and a 4-digit PIN, then use this access code.'}
};
messages.ja = { ...messages.en, appName:'チェンマイ生活ガイド',loginLead:'カフェ、レストラン、アクティビティ、また行きたい場所。',language:'言語',login:'ログイン',register:'登録',yourName:'お名前',nameLoginHint:'登録時の名前を選択または入力',nameExample:'例: Elvis',pin4:'4桁 PIN',pinHint:'ログインごとにこの4桁を入力',enterGuide:'ガイドを開く',nameRegisterHint:'次回以降のログインに使用、2から24文字',registerNameExample:'例: ハナ',setPin:'4桁 PIN を設定',accessCode:'招待コード',codeHint:'ガイド管理者から受け取ってください',codePlaceholder:'招待コードを入力',registerEnter:'登録して開く',todayWhere:'今日はどこへ？',adminConsole:'管理画面',logout:'ログアウト',searchPlaceholder:'場所、エリア、料理、メモを検索…',nearby:'近くにあるもの',range:'距離',nearbyHint:'位置情報を許可し、距離順で表示',locating:'現在地を取得中…',locationUnsupported:'このブラウザは位置情報に対応していません',locationDenied:'近くの場所を見るには位置情報を許可してください',locationFailed:'現在地を取得できません',nearbyCount:'{range}以内に {count} 件',qNimman:'ニマン周辺',qHome:'家の近く',qSunset:'夕日',qRiver:'リバーサイド',qNight:'夜間営業',savedPlaces:'件の保存場所',globeMode:'地球モード',listMode:'リスト',mapTitle:'Caishen のチェンマイおすすめ',autoTour:'自動巡回',paused:'一時停止',fullscreen:'全画面',exitFullscreen:'全画面を終了',empty:'条件に合う場所がありません。',all:'すべて',updated:'更新',remembered:'以前の名前を選択',otherName:'別の名前を使う…',distanceHint:'「近くにあるもの」を開くと距離を表示',distanceM:'{n} m',distanceKm:'{n} km',openNow:'今すぐ開く →',viewDetail:'詳細を見る →',fullGuide:'完全なガイドを開く',adminTitle:'ガイド管理',users:'ユーザー',accounts:'アカウント',lastLogin:'最終ログイン',never:'未登録',allow:'利用可',restrict:'外部リンク制限',disabled:'停止',role:'権限',member:'一般ユーザー',administrator:'管理者',codes:'登録コード',generate:'コード作成',used:'使用済み',remaining:'残り',available:'利用可',stopped:'停止済み',copyInvite:'招待をコピー',copied:'コピー済み',revoke:'停止して残数をクリア',activity:'最近のアクティビティ',activityHint:'ログイン、登録、管理操作' };
Object.assign(messages.en, { locating:'Getting your location…', locationUnsupported:'This browser does not support location', locationDenied:'Allow location to see nearby places', locationFailed:'Unable to get your location right now', coordinatesMissing:'Place coordinates are incomplete; ask an administrator to configure maps', nearbyCount:'{count} places within {range}; choose a category to narrow the results', statusUpdated:'User status updated' });
Object.assign(messages.th, { locating:'กำลังรับตำแหน่งของคุณ…', locationUnsupported:'เบราว์เซอร์นี้ไม่รองรับตำแหน่ง', locationDenied:'อนุญาตตำแหน่งเพื่อดูสถานที่ใกล้เคียง', locationFailed:'ไม่สามารถรับตำแหน่งได้ในขณะนี้', coordinatesMissing:'พิกัดสถานที่ยังไม่ครบ โปรดแจ้งผู้ดูแล', nearbyCount:'{count} สถานที่ภายใน {range} เลือกหมวดหมู่เพิ่มเติมได้', statusUpdated:'อัปเดตสถานะแล้ว' });
Object.assign(messages.ja, { coordinatesMissing:'座標情報が不足しています。管理者に地図設定を依頼してください',statusUpdated:'ユーザー状態を更新しました' });
Object.assign(messages.zh, { manualCodeTitle:'手动增补历史授权码', manualCodeHint:'将已经发给朋友的旧码恢复为可用', manualCodePlaceholder:'输入历史授权码', importCode:'增补授权码', historicalCode:'历史授权码', imported:'已增补' });
Object.assign(messages.en, { manualCodeTitle:'Restore a historical access code', manualCodeHint:'Make an old code already shared with a friend usable again', manualCodePlaceholder:'Enter historical access code', importCode:'Restore code', historicalCode:'Historical access code', imported:'Restored' });
Object.assign(messages.th, { manualCodeTitle:'เพิ่มรหัสเชิญเดิม', manualCodeHint:'ทำให้รหัสเก่าที่เคยส่งให้เพื่อนกลับมาใช้ได้', manualCodePlaceholder:'กรอกรหัสเชิญเดิม', importCode:'เพิ่มรหัส', historicalCode:'รหัสเชิญเดิม', imported:'เพิ่มแล้ว' });
Object.assign(messages.ja, { manualCodeTitle:'過去の招待コードを復元',manualCodeHint:'既に友人に送った旧コードを再利用可能にします',manualCodePlaceholder:'過去のコードを入力',importCode:'コードを復元',historicalCode:'過去の招待コード',imported:'復元済み' });
Object.assign(messages.zh, { searchAction:'搜索 ↵', keyInfo:'关键信息', hours:'营业时间', closedDay:'休息日', phone:'电话', website:'官网 / 在线预订', reservable:'支持预订', notReservable:'未标明在线预订', googleInfoPending:'营业时间、电话和 Google 照片等待地图服务接入', guidePhotos:'手册照片', googlePhotos:'Google Maps 照片', photoSource:'查看 Google Maps 原图', mapsSource:'实时信息来自 Google Maps', loadingInfo:'正在读取最新营业信息…' });
Object.assign(messages.en, { searchAction:'Search ↵', keyInfo:'Key information', hours:'Opening hours', closedDay:'Closed', phone:'Phone', website:'Website / booking', reservable:'Reservations available', notReservable:'Online booking not listed', googleInfoPending:'Opening hours, phone, and Google photos will appear after Maps service is connected', guidePhotos:'Guide photos', googlePhotos:'Google Maps photos', photoSource:'View original on Google Maps', mapsSource:'Live information from Google Maps', loadingInfo:'Loading current business information…' });
Object.assign(messages.th, { searchAction:'ค้นหา ↵', keyInfo:'ข้อมูลสำคัญ', hours:'เวลาทำการ', closedDay:'วันหยุด', phone:'โทรศัพท์', website:'เว็บไซต์ / จองออนไลน์', reservable:'รองรับการจอง', notReservable:'ไม่ระบุการจองออนไลน์', googleInfoPending:'เวลาทำการ โทรศัพท์ และรูป Google จะแสดงเมื่อเชื่อมต่อบริการแผนที่', guidePhotos:'รูปจากคู่มือ', googlePhotos:'รูปจาก Google Maps', photoSource:'ดูภาพต้นฉบับใน Google Maps', mapsSource:'ข้อมูลสดจาก Google Maps', loadingInfo:'กำลังโหลดข้อมูลล่าสุด…' });
Object.assign(messages.ja, { searchAction:'検索 ↵',keyInfo:'基本情報',hours:'営業時間',closedDay:'定休日',phone:'電話',website:'ウェブサイト / 予約',reservable:'オンライン予約可',notReservable:'オンライン予約の記載なし',googleInfoPending:'地図サービス接続後に営業時間、電話、Google 写真を表示します',guidePhotos:'ガイドの写真',googlePhotos:'Google Maps の写真',photoSource:'Google Maps で元画像を見る',mapsSource:'Google Maps の最新情報',loadingInfo:'最新の営業情報を読み込み中…' });
Object.assign(messages.zh, { sharePlace:'分享地点',stars:'颗星',coAdmin:'联合管理员',starsToAdmin:'再分享 {count} 个地点成为联合管理员',shareTitle:'把好地方放进手册',shareLead:'感谢每一位愿意分享的人。每个不重复的有效地址奖励 5 颗星，30 颗星自动成为联合管理员。填写时会自动检查地址是否重复，避免重复添加。',mapsAddress:'① Google 地图地址（必填）',mapsHint:'在 Google 地图点「分享」→「复制链接」，粘贴到这里。短链接（maps.app.goo.gl）和完整链接都可以。粘贴后系统会自动读取店名并检查是否重复；如果已收藏，会提示你直接打开原地点修改。',reasonTag:'③ 推荐原因（必填）',reasonHint:'这是搜索时最常用的记忆标签，例如「必吃」「环境好」。可从下拉框选，也可点「自己填写…」自定义，最多 8 个字。',category:'④ 类别（必填）',categoryHint:'决定地点出现在哪个筛选分类。优先选已有类别，确实没有再点「自己填写…」新增，最多 4 个字。',showName:'⑥ 是否显示分享者姓名（必填）',showNameHint:'选择「公开我的名字」会显示「由谁分享」；选择「不公开名字」时只显示「朋友分享」，不会泄露你的名字。',yesPublic:'公开我的名字',noPrivate:'不公开名字',photos:'⑦ 照片（可选）',photosHint:'最多 3 张。优先选清楚的门面、环境或招牌菜；手机上传前会自动压缩，每张不超过 2.5MB。',details:'⑧ 详细描述（可选）',detailsHint:'可以写适合谁、推荐菜、停车或注意事项，最多 500 字。留空也可以，不影响分享。',submitShare:'提交分享',customOption:'自己填写…',customCategory:'新增类别',customReason:'填写短标签',shareSuccess:'感谢分享，已获得 5 颗星！',sharePromoted:'恭喜，你已自动成为联合管理员。',sharedBy:'由 {name} 分享',friendShared:'朋友分享',imageUnavailable:'这张照片暂时无法显示' });
Object.assign(messages.en, { sharePlace:'Share a place',stars:'stars',coAdmin:'Co-administrator',starsToAdmin:'Share {count} more places to become a co-administrator',shareTitle:'Add a good place to the guide',shareLead:'Thank you for sharing. Each new valid address earns 5 stars. At 30 stars you automatically become a co-administrator.',mapsAddress:'Google Maps link',mapsHint:'In Google Maps, tap Share and paste the copied link here.',reasonTag:'Why you recommend it',reasonHint:'This short tag is the main search memory. Custom tags are limited to 8 characters.',category:'Category',categoryHint:'Categories organize filters. Choose an existing one first, or add one up to 4 characters.',showName:'Show your name',showNameHint:'Public shows who shared it. Private displays “Shared by a friend”.',yesPublic:'Show my name',noPrivate:'Keep my name private',photos:'Photos (optional)',photosHint:'Up to 3 clear storefront, interior, or signature-dish photos. They are compressed before upload.',details:'Details (optional)',detailsHint:'Add who it suits, signature dishes, parking, or useful notes. Up to 500 characters.',submitShare:'Share place',customOption:'Add my own…',customCategory:'New category',customReason:'Short tag',shareSuccess:'Thank you! You earned 5 stars.',sharePromoted:'You are now a co-administrator.',sharedBy:'Shared by {name}',friendShared:'Shared by a friend',imageUnavailable:'This photo is temporarily unavailable' });
Object.assign(messages.th, { sharePlace:'แชร์สถานที่',stars:'ดาว',coAdmin:'ผู้ดูแลร่วม',starsToAdmin:'แชร์อีก {count} แห่งเพื่อเป็นผู้ดูแลร่วม',shareTitle:'เพิ่มสถานที่ดีๆ ลงในคู่มือ',shareLead:'ขอบคุณทุกคนที่แบ่งปัน ที่อยู่ใหม่ที่ถูกต้องรับ 5 ดาว และครบ 30 ดาวจะเป็นผู้ดูแลร่วมอัตโนมัติ',mapsAddress:'ลิงก์ Google Maps',mapsHint:'กดแชร์ใน Google Maps แล้ววางลิงก์ที่คัดลอกไว้',reasonTag:'เหตุผลที่แนะนำ',reasonHint:'แท็กสั้นนี้ใช้ค้นหาเป็นหลัก กำหนดเองได้ไม่เกิน 8 ตัวอักษร',category:'หมวดหมู่',categoryHint:'ใช้สำหรับตัวกรอง เลือกของเดิมก่อน หรือเพิ่มใหม่ไม่เกิน 4 ตัวอักษร',showName:'แสดงชื่อผู้แชร์',showNameHint:'แบบสาธารณะจะแสดงชื่อ แบบส่วนตัวจะแสดงว่าเพื่อนเป็นผู้แชร์',yesPublic:'แสดงชื่อของฉัน',noPrivate:'ไม่แสดงชื่อ',photos:'รูปภาพ (ไม่บังคับ)',photosHint:'สูงสุด 3 รูป เลือกรูปหน้าร้าน บรรยากาศ หรือเมนูเด่นที่ชัดเจน',details:'รายละเอียด (ไม่บังคับ)',detailsHint:'เขียนว่าเหมาะกับใคร เมนูแนะนำ ที่จอดรถ หรือข้อควรรู้ สูงสุด 500 ตัวอักษร',submitShare:'ส่งสถานที่',customOption:'เพิ่มเอง…',customCategory:'หมวดใหม่',customReason:'แท็กสั้น',shareSuccess:'ขอบคุณ ได้รับ 5 ดาวแล้ว',sharePromoted:'คุณเป็นผู้ดูแลร่วมแล้ว',sharedBy:'แชร์โดย {name}',friendShared:'เพื่อนเป็นผู้แชร์',imageUnavailable:'ไม่สามารถแสดงรูปนี้ชั่วคราว' });
Object.assign(messages.ja, { sharePlace:'場所を共有',stars:'スター',coAdmin:'共同管理者',starsToAdmin:'あと {count} 件共有すると共同管理者になります',shareTitle:'おすすめの場所を追加',shareLead:'共有に感謝します。重複しない有効な住所ごとに5スター、30スターで共同管理者になります。',mapsAddress:'Google Maps リンク',mapsHint:'Google Maps の「共有」からリンクをコピーして貼り付けてください。',reasonTag:'おすすめ理由',reasonHint:'検索で使う短い記憶タグです。カスタムは8文字まで。',category:'カテゴリ',categoryHint:'絞り込みに使います。既存を優先し、新規は4文字まで。',showName:'共有者名を表示',showNameHint:'公開では名前、非公開では「友人からの共有」と表示します。',yesPublic:'名前を公開',noPrivate:'名前を非公開',photos:'写真（任意）',photosHint:'店頭、店内、人気メニューの写真を最大3枚。',details:'詳細（任意）',detailsHint:'おすすめメニュー、駐車場、注意点などを500文字以内で。',submitShare:'共有する',customOption:'自分で入力…',customCategory:'新しいカテゴリ',customReason:'短いタグ',shareSuccess:'ありがとうございます。5スター獲得しました。',sharePromoted:'共同管理者になりました。',sharedBy:'{name} さんの共有',friendShared:'友人からの共有',imageUnavailable:'この写真は現在表示できません' });
Object.assign(messages.zh, { editPlace:'编辑展示资料',editLead:'管理员的修改会立即影响全部用户，并保留操作记录。Notion 原始内容不会被改写。',displayName:'显示名称',memoryLabel:'记忆标签',tagsLabel:'搜索标签',phoneLabel:'电话',websiteLabel:'官网',hoursLabel:'营业时间',photoUrls:'展示照片链接',saveChanges:'保存并立即更新',savedChanges:'已更新，所有用户现在都能看到。',maintainedBy:'最近由 {name} 维护' });
Object.assign(messages.en, { editPlace:'Edit displayed information',editLead:'Administrator changes are shown to everyone immediately and audited. The original Notion content is not rewritten.',displayName:'Display name',memoryLabel:'Memory label',tagsLabel:'Search tags',phoneLabel:'Phone',websiteLabel:'Website',hoursLabel:'Opening hours',photoUrls:'Photo URLs',saveChanges:'Save and publish',savedChanges:'Updated. Everyone can now see the changes.',maintainedBy:'Maintained by {name}' });
Object.assign(messages.th, { editPlace:'แก้ไขข้อมูลที่แสดง',editLead:'การแก้ไขของผู้ดูแลจะแสดงต่อทุกคนทันทีและมีบันทึก โดยไม่แก้ไขต้นฉบับ Notion',displayName:'ชื่อที่แสดง',memoryLabel:'แท็กความจำ',tagsLabel:'แท็กค้นหา',phoneLabel:'โทรศัพท์',websiteLabel:'เว็บไซต์',hoursLabel:'เวลาเปิด',photoUrls:'ลิงก์รูปภาพ',saveChanges:'บันทึกและเผยแพร่',savedChanges:'อัปเดตแล้ว ทุกคนเห็นการเปลี่ยนแปลงได้แล้ว',maintainedBy:'ดูแลล่าสุดโดย {name}' });
Object.assign(messages.ja, { editPlace:'表示情報を編集',editLead:'管理者の変更はすべてのユーザーに即時反映され、操作履歴に記録されます。Notion の原本は変更しません。',displayName:'表示名',memoryLabel:'記憶タグ',tagsLabel:'検索タグ',phoneLabel:'電話',websiteLabel:'ウェブサイト',hoursLabel:'営業時間',photoUrls:'表示写真のURL',saveChanges:'保存して公開',savedChanges:'更新しました。すべてのユーザーに反映されています。',maintainedBy:'最終更新: {name}' });
Object.assign(messages.zh, { globeMode:'平面地图', flatMapNote:'平面地图 · 四边各距市中心 50 公里', outsideTitle:'50 公里之外（{n}）', outsideLead:'这些地点距市中心超过 50 公里：超出上下左右边界的用 ▲ 标在边界上，其余在方框内、虚线圆外。', outsideKm:'距市中心 {n} 公里', boundaryNote:'以清迈市中心为中心 · 上下左右各 50 公里' });
Object.assign(messages.en, { globeMode:'Flat map', flatMapNote:'Flat map · 50 km from the centre on each side', outsideTitle:'Beyond 50 km ({n})', outsideLead:'These places are more than 50 km from the centre: those outside the four edges are marked with ▲ on the boundary, the rest stay inside the square but outside the dashed circle.', outsideKm:'{n} km from the centre', boundaryNote:'Centred on Chiang Mai · 50 km on each side' });
Object.assign(messages.ja, { globeMode:'平面地図', flatMapNote:'平面地図・四辺それぞれ市中心から 50 km', outsideTitle:'50 km 圏外（{n} 件）', outsideLead:'市中心から 50 km を超える地点です。四辺の外にある地点は境界上に ▲ で示し、それ以外は枠内・破線円外にあります。', outsideKm:'市中心から {n} km', boundaryNote:'チェンマイ市中心・上下左右それぞれ 50 km' });
Object.assign(messages.th, { globeMode:'แผนที่ระนาบ', flatMapNote:'แผนที่ระนาบ · ขอบแต่ละด้านห่างจากใจกลางเมือง 50 กม.', outsideTitle:'เกิน 50 กม. ({n} แห่ง)', outsideLead:'สถานที่เหล่านี้อยู่เกิน 50 กม. จากใจกลางเมือง โดยที่อยู่นอกขอบทั้งสี่แสดงด้วย ▲ บนขอบเขต ส่วนที่เหลืออยู่ในกรอบแต่นอกวงกลมเส้นประ', outsideKm:'ห่างจากใจกลางเมือง {n} กม.', boundaryNote:'ใจกลางเชียงใหม่ · ทุกด้าน 50 กม.' });

/* v24 插画导览地图：受控聚焦，四语文案 */
Object.assign(messages.zh, { guideTitle:'清迈地图介绍', globeMode:'导览地图', backAll:'返回所有列表', snapCoffee:'最近的咖啡馆', nearbyCategory:'这附近看什么', allCategories:'所有类别', recenter:'回到全图', guideHint:'地图自动聚焦到最近的咖啡馆，无需拖动或缩放', focusRange:'已吸附 · 3 公里内{cat}共 {n} 个地点', guideEmpty:'附近 3 公里暂无该类别地点，试试「所有类别」', snapped:'已吸附到最近的咖啡馆 {name}（{n} 公里）', coffeeMissing:'暂时没有可用坐标的咖啡馆' });
Object.assign(messages.en, { guideTitle:'Chiang Mai Guide Map', globeMode:'Guide map', backAll:'All places', snapCoffee:'Nearest café', nearbyCategory:'What to see nearby', allCategories:'All categories', recenter:'Whole map', guideHint:'The map snaps to the nearest café — no dragging or zooming needed', focusRange:'Snapped · {n} places ({cat}) within 3 km', guideEmpty:'Nothing in this category within 3 km. Try “All categories”.', snapped:'Snapped to {name} ({n} km away)', coffeeMissing:'No café with coordinates is available yet' });
Object.assign(messages.ja, { guideTitle:'チェンマイ案内地図', globeMode:'案内地図', backAll:'全リストへ', snapCoffee:'最寄りのカフェ', nearbyCategory:'近くで見るもの', allCategories:'すべてのカテゴリ', recenter:'全体地図', guideHint:'地図は最寄りのカフェに自動で吸着します。ドラッグやズームは不要です', focusRange:'吸着済み · 3 km 以内 {cat} {n} 件', guideEmpty:'3 km 以内にこのカテゴリはありません。「すべて」をお試しください', snapped:'{name} に吸着（{n} km）', coffeeMissing:'座標のあるカフェがまだありません' });
Object.assign(messages.th, { guideTitle:'แผนที่นำเที่ยวเชียงใหม่', globeMode:'แผนที่นำเที่ยว', backAll:'รายการทั้งหมด', snapCoffee:'คาเฟ่ที่ใกล้ที่สุด', nearbyCategory:'ดูอะไรใกล้ ๆ นี้', allCategories:'ทุกหมวดหมู่', recenter:'แผนที่ทั้งหมด', guideHint:'แผนที่ snap ไปคาเฟ่ที่ใกล้ที่สุดโดยอัตโนมัติ ไม่ต้องลากหรือซูม', focusRange:'Snap แล้ว · 3 กม. {cat} {n} แห่ง', guideEmpty:'ไม่มีสถานที่ในหมวดนี้ภายใน 3 กม. ลองเลือก "ทุกหมวดหมู่"', snapped:'Snap ไปที่ {name} ({n} กม.)', coffeeMissing:'ยังไม่มีคาเฟ่ที่มีพิกัด' });

/* v25 themes, public share link, version info */
Object.assign(messages.zh, { theme:'主题风格',shareLink:'分享此地点',sharePublicTitle:'公开分享链接',sharePublicLead:'链接无需登录即可打开，仅展示店名、地址、电话、营业时间与照片等公开信息，不含个人备注。',shareCopy:'复制链接',shareSystem:'用其他应用分享',shareOpen:'打开分享页',shareWechat:'分享到微信',shareWechatHint:'在微信内打开本页后，点右上角「···」发送给朋友；或复制链接粘贴到微信。分享页可直接显示店名与地址。',sharePreparing:'正在生成安全链接…',shareReady:'公开链接已生成',shareFailed:'暂时无法生成链接，请稍后再试',shareNoBrowser:'当前浏览器不支持系统分享，请复制链接。',sharePrivacy:'公开信息 · 无需登录' });
Object.assign(messages.en, { theme:'Theme',shareLink:'Share this place',sharePublicTitle:'Public share link',sharePublicLead:'Anyone with the link can open it without logging in. Only public details (name, address, phone, hours, photos) are shown — no private notes.',shareCopy:'Copy link',shareSystem:'Share via apps',shareOpen:'Open share page',shareWechat:'Share to WeChat',shareWechatHint:'When open inside WeChat, tap “···” to send to a friend; or copy the link and paste it into WeChat. The page shows the name and address directly.',sharePreparing:'Creating a secure link…',shareReady:'Public link ready',shareFailed:'Could not create the link. Please try again.',shareNoBrowser:'System sharing is unavailable; please copy the link.',sharePrivacy:'Public information · No login needed' });
Object.assign(messages.ja, { theme:'テーマ',shareLink:'この場所を共有',sharePublicTitle:'公開リンク',sharePublicLead:'リンクを持つ人はログインせずに開けます。店名・住所・電話・営業時間・写真のみ表示し、個人メモは含みません。',shareCopy:'リンクをコピー',shareSystem:'他のアプリで共有',shareOpen:'共有ページを開く',shareWechat:'WeChat で共有',shareWechatHint:'WeChat 内で開いた場合は右上「···」で友達に送信、またはリンクをコピーして貼り付けてください。',sharePreparing:'安全なリンクを作成中…',shareReady:'公開リンクを作成しました',shareFailed:'リンクを作成できませんでした',shareNoBrowser:'システム共有は利用できません。リンクをコピーしてください。',sharePrivacy:'公開情報 · ログイン不要' });
Object.assign(messages.th, { theme:'ธีม',shareLink:'แชร์สถานที่นี้',sharePublicTitle:'ลิงก์แชร์สาธารณะ',sharePublicLead:'ทุกคนที่มีลิงก์สามารถเปิดได้โดยไม่ต้องล็อกอิน แสดงเฉพาะชื่อ ที่อยู่ โทรศัพท์ เวลาทำการ และรูปภาพ ไม่รวมบันทึกส่วนตัว',shareCopy:'คัดลอกลิงก์',shareSystem:'แชร์ผ่านแอป',shareOpen:'เปิดหน้าแชร์',shareWechat:'แชร์ไป WeChat',shareWechatHint:'เมื่อเปิดใน WeChat ให้แตะ “···” เพื่อส่งให้เพื่อน หรือคัดลอกลิงก์ไปวางใน WeChat',sharePreparing:'กำลังสร้างลิงก์ที่ปลอดภัย…',shareReady:'พร้อมลิงก์สาธารณะแล้ว',shareFailed:'สร้างลิงก์ไม่สำเร็จ กรุณาลองใหม่',shareNoBrowser:'ไม่รองรับการแชร์ผ่านระบบ กรุณาคัดลอกลิงก์',sharePrivacy:'ข้อมูลสาธารณะ · ไม่ต้องล็อกอิน' });

/* v26 编辑表单：逐项输入提示 + 实时字数 */
Object.assign(messages.zh, { editHintDisplayName:'手册中显示的名字，顾客看到的就是它', editHintMemory:'卡片上那句简短描述，也用于搜索。从 Notion 导入的历史备注可能较长，直接保留即可，不影响保存。', editHintCategory:'从九个标准大类选择', editHintTags:'可选，最多五个标签，每个最多五个字，用逗号分隔。', editHintDescription:'适合谁、推荐菜、停车或注意事项', editHintPhone:'顾客可拨打的联系电话，可留空', editHintWebsite:'以 https:// 开头的完整网址，可留空', editHintHours:'每行一天，例如：星期三：10:00-22:00', editHintMaps:'从 Google 地图的"分享"菜单复制的链接', editHintPhotos:'每行一个 https:// 图片链接，最多 3 张', counterChars:'{n} / {max} 字', counterItems:'{n} / {max} 个', counterLines:'{n} / {max} 行' });
Object.assign(messages.en, { editHintDisplayName:'The name shown in the guide — what customers see', editHintMemory:'The short line on the card, also used for search. Notes imported from Notion may be long; keeping them as-is is fine.', editHintCategory:'Choose one of the nine categories', editHintTags:'Optional: up to five comma-separated tags, five characters each.', editHintDescription:'Who it suits, signature dishes, parking, or useful notes', editHintPhone:'A phone number customers can call; optional', editHintWebsite:'Full URL starting with https://; optional', editHintHours:'One line per day, e.g. Wednesday: 10:00-22:00', editHintMaps:'Link copied from the Share menu in Google Maps', editHintPhotos:'One https:// image URL per line, up to 3', counterChars:'{n} / {max} chars', counterItems:'{n} / {max} items', counterLines:'{n} / {max} lines' });
Object.assign(messages.ja, { editHintDisplayName:'手册に表示される名字。顧客が見る名前です', editHintMemory:'カードに表示される短い説明文。検索にも使われます。Notion から取り込んだ古い備考は長くてもそのままで構いません', editHintCategory:'9 つのカテゴリーから選択', editHintTags:'任意。カンマ区切りで最大5個、各5文字まで。', editHintDescription:'おすすめの人、名物料理、駐車場など', editHintPhone:'顧客がかけられる電話番号。空欄可', editHintWebsite:'https:// で始まる完全なURL。空欄可', editHintHours:'1行に1日、例：水曜日：10:00-22:00', editHintMaps:'Google マップの「共有」メニューからコピーしたリンク', editHintPhotos:'1行に1つの https:// 画像URL、最大3枚', counterChars:'{n} / {max} 文字', counterItems:'{n} / {max} 個', counterLines:'{n} / {max} 行' });
Object.assign(messages.th, { editHintDisplayName:'ชื่อที่แสดงในคู่มือ ซึ่งลูกค้าจะเห็น', editHintMemory:'ข้อความสั้นบนการ์ด ใช้ค้นหาด้วย บันทึกเดิมจาก Notion อาจยาวได้ และปล่อยไว้ได้ตามเดิม', editHintCategory:'เลือกหนึ่งจากเก้าหมวดหมู่', editHintTags:'ไม่บังคับ สูงสุดห้าแท็ก แท็กละห้าอักขระ คั่นด้วยจุลภาค', editHintDescription:'เหมาะกับใคร เมนูเด่น ที่จอดรถ หรือข้อควรรู้', editHintPhone:'เบอร์โทรที่ลูกค้าโทรได้ เว้นว่างได้', editHintWebsite:'URL เต็มที่ขึ้นต้นด้วย https:// เว้นว่างได้', editHintHours:'หนึ่งบรรทัดต่อหนึ่งวัน เช่น วันพุธ: 10:00-22:00', editHintMaps:'ลิงก์ที่คัดลอกจากเมนู "แชร์" ใน Google Maps', editHintPhotos:'หนึ่งบรรทัดต่อลิงก์รูป https:// สูงสุด 3 รูป', counterChars:'{n} / {max} ตัวอักษร', counterItems:'{n} / {max} รายการ', counterLines:'{n} / {max} บรรทัด' });
Object.assign(messages.zh, { botPlaceName:'② 地点名称（可选）', botPlaceNameHint:'通常不用填——系统会自动从 Google 地图读取店名。只有当短链接识别不出店名时才手动填写；这个名字会用于卡片标题和搜索。', botPlaceNamePlaceholder:'例如：宁曼路某咖啡馆', botTitle:'Bot 自动导入', botHint:'MausBot / Hermes 可用下面的接口自动添加地点，令牌仅两位管理员可见。', botEndpoint:'添加接口', botStatusEndpoint:'状态接口', botToken:'Bot 令牌', botTokenStatus:'状态', botEnabled:'已启用', botDisabled:'未配置', botCopyToken:'复制令牌', botRotate:'保存 / 轮换令牌', botGenerate:'留空则自动生成', botRecent:'最近导入', botNoImports:'暂无自动导入记录', botDuplicate:'同一地图链接或 externalId 不会重复导入', botTokenUpdated:'Bot 令牌已更新', botSettingsHint:'支持 Authorization: Bearer <token> 或 X-Bot-Token 请求头。', botDisable:'停用 Bot' });
Object.assign(messages.en, { botPlaceName:'Place name (optional)', botPlaceNameHint:'Fill this in when a short link does not reveal the name; it is used for search and the card title.', botPlaceNamePlaceholder:'e.g. Nimman coffee shop', botTitle:'Bot auto-import', botHint:'MausBot / Hermes can add places through the endpoints below. The token is visible only to administrators.', botEndpoint:'Add endpoint', botStatusEndpoint:'Status endpoint', botToken:'Bot token', botTokenStatus:'Status', botEnabled:'Enabled', botDisabled:'Not configured', botCopyToken:'Copy token', botRotate:'Save / rotate token', botGenerate:'Leave empty to generate', botRecent:'Recent imports', botNoImports:'No automatic imports yet', botDuplicate:'The same Maps URL or externalId is never imported twice', botTokenUpdated:'Bot token updated', botSettingsHint:'Send Authorization: Bearer <token> or X-Bot-Token header.', botDisable:'Disable bot' });
Object.assign(messages.th, { botPlaceName:'ชื่อสถานที่ (ไม่บังคับ)', botPlaceNameHint:'กรองชื่อไม่เจอจากลิงก์สั้น ให้กรอกชื่อที่นี่ จะใช้ค้นหาและเป็นชื่อบัตร', botPlaceNamePlaceholder:'เช่น คาเฟ่ถนนนิมมาน', botTitle:'นำเข้าโดย Bot', botHint:'MausBot / Hermes สามารถเพิ่มสถานที่ผ่าน API ด้านล่าง โทเค็นเห็นเฉพาะผู้ดูแล', botEndpoint:'API เพิ่มสถานที่', botStatusEndpoint:'API สถานะ', botToken:'โทเค็น Bot', botTokenStatus:'สถานะ', botEnabled:'เปิดใช้งาน', botDisabled:'ยังไม่ได้ตั้งค่า', botCopyToken:'คัดลอกโทเค็น', botRotate:'บันทึก / เปลี่ยนโทเค็น', botGenerate:'เว้นว่างเพื่อสร้างอัตโนมัติ', botRecent:'รายการนำเข้าล่าสุด', botNoImports:'ยังไม่มีรายการนำเข้า', botDuplicate:'ลิงก์ Maps หรือ externalId เดิมจะไม่ถูกนำเข้าซ้ำ', botTokenUpdated:'อัปเดตโทเค็น Bot แล้ว', botSettingsHint:'ส่ง Header Authorization: Bearer <token> หรือ X-Bot-Token', botDisable:'ปิด Bot' });
Object.assign(messages.ja, { botPlaceName:'場所名（任意）', botPlaceNameHint:'短縮リンクから店名を取得できない場合は入力してください。検索とカード名に使われます。', botPlaceNamePlaceholder:'例：ニマン通りのカフェ', botTitle:'Bot 自動追加', botHint:'MausBot / Hermes は以下の API で場所を追加できます。トークンは管理者のみ表示されます。', botEndpoint:'追加 API', botStatusEndpoint:'ステータス API', botToken:'Bot トークン', botTokenStatus:'状態', botEnabled:'有効', botDisabled:'未設定', botCopyToken:'トークンをコピー', botRotate:'保存 / 更新', botGenerate:'空欄で自動生成', botRecent:'最近の追加', botNoImports:'自動追加はまだありません', botDuplicate:'同じ Maps URL または externalId は重複追加しません', botTokenUpdated:'Bot トークンを更新しました', botSettingsHint:'Authorization: Bearer <token> または X-Bot-Token ヘッダーを使用', botDisable:'Bot を無効化' });
Object.assign(messages.zh, { nameOne:'① 名字一（例如朋友名）', nameTwo:'② 名字二（例如地点/区域）', customNameHint:'这两个名字是全局默认前缀：填写后系统自动用 ‖ 连接，再拼上 Google 地图店名，例如填「Jerry汗蒸馆」和「杭东」，地点显示为「Jerry汗蒸馆‖杭东@店名」。每个建议 4 个字以内，留空则不启用。名字也会加入搜索索引。', customNamePlaceholder:'例如 Jerry汗蒸馆', duplicateTitle:'这个地点已经收藏', duplicateHint:'同一个 Google 地图地址不能重复添加。你可以直接打开原地点查看或修改。', openOriginal:'打开原地点修改', checkingDuplicate:'正在检查是否重复…', noDuplicate:'这个地址还没有收藏，可以继续添加' });
Object.assign(messages.en, { nameOne:'Name 1', nameTwo:'Name 2', customNameHint:'Two custom names are joined with ‖, then combined with the Google Maps place name, e.g. "Jerry‖Nimman@place". Max 4 characters each.', customNamePlaceholder:'e.g. Jerry Sauna', duplicateTitle:'This place is already saved', duplicateHint:'The same Google Maps address cannot be added twice. Open the original place to view or edit it.', openOriginal:'Open original to edit', checkingDuplicate:'Checking for duplicates…', noDuplicate:'Not saved yet, you can continue' });
Object.assign(messages.zh, { namePrefixTitle:'名称前缀', namePrefixHint:'最多 3 个前缀（每个最多 8 字），可用朋友名、地点或相关词。前缀会与从 Google Maps 读取的店名、细分类别合并成「前缀 // 店名 // 类别」，并加入搜索索引。', namePrefixPlaceholder:'例如：杰瑞推荐，宁曼，适合办公（逗号分隔）', namePrefixSave:'保存前缀', namePrefixClear:'清空前缀', namePrefixCurrent:'当前前缀', namePrefixNone:'未设置（使用分享时的推荐原因作前缀）', repairTitle:'恢复历史记录', repairHint:'一键扫描全部分享记录：自动从 Google 地图短链读取真实店名，补齐坐标和检索字段。已经正常的记录不会改动。服务启动时也会自动执行一次。', repairRun:'立即恢复全部记录', repairDone:'已处理 {repaired} 条，解析店名 {resolved} 条，仍缺少 {pending} 条' });
Object.assign(messages.en, { namePrefixTitle:'Name prefixes', namePrefixHint:'Up to 3 prefixes (8 chars each), e.g. a friend, area or note. Prefixes are merged with the Google Maps place name and detailed category as "prefix // place // category" and added to search.', namePrefixPlaceholder:'e.g. Jerrys pick, Nimman, Work friendly (comma separated)', namePrefixSave:'Save prefixes', namePrefixClear:'Clear prefixes', namePrefixCurrent:'Current prefixes', namePrefixNone:'Not set (share reason is used)', repairTitle:'Restore legacy records', repairHint:'Fill missing place names, coordinates and search fields in older shares; short links are resolved again', repairRun:'Start restore', repairDone:'Processed {repaired}, resolved {resolved}, still missing {pending}' });
const t = (key, vars = {}) => Object.entries(vars).reduce((text, [name, value]) => text.replaceAll(`{${name}}`, value), messages[language]?.[key] || messages.zh[key] || key);
function applyLanguage() { document.documentElement.lang = language === 'zh' ? 'zh-CN' : language; updateMapEdges(); document.querySelectorAll('[data-i18n]').forEach(node => { node.textContent = t(node.dataset.i18n); }); document.querySelectorAll('[data-i18n-placeholder]').forEach(node => { node.placeholder = t(node.dataset.i18nPlaceholder); }); document.querySelectorAll('.language-select').forEach(select => { select.value = language; }); if (data) { renderRemembered(); renderCategories(); renderGuideControls(); render(); } }
const categoryPalette = ['#e96f43', '#2f7d69', '#d59b2d', '#6c67a9', '#3c78a8', '#b45b78', '#657d3e', '#9a6544', '#297e8d', '#8e6eaf', '#c47734', '#4f8275'];
const categoryColor = category => categoryPalette[Math.max(0, data?.categories?.indexOf(category) || 0) % categoryPalette.length];
function categoryMeta(category = '') { const rules = [
  [/咖啡/, '☕', '咖啡'], [/宁曼/, '🛵', '宁曼'], [/大自然|周边好玩/, '🌿', '自然'], [/落日/, '☀️', '落日'], [/宝藏好喝/, '🥤', '好喝'], [/Party/i, '🎉', '派对'], [/市集/, '🛍️', '市集'], [/自助餐|火锅/, '🍲', '自助'], [/酒吧/, '🍸', '酒吧'], [/温泉|spa/i, '♨️', '温泉'], [/碳水|泰餐/, '🍜', '泰餐'], [/Brunch|减脂/i, '🥗', '早午'], [/肉|蛋白质|中餐/, '🥩', '肉食'], [/巷子/, '🏘️', '巷里'], [/GYM|Fitness|按摩|Playing/i, '🏋️', '健身'], [/活动|Yuga/i, '🧘', '活动'], [/湄林|一小时/, '⛰️', '湄林'], [/Hostels/i, '🛏️', '青旅'], [/租车/, '🚗', '租车'], [/DJ/, '🎧', '音乐'], [/换汇/, '💱', '换汇'], [/财绅在哪里/, '📍', '财绅'], [/摩托维修/, '🔧', '修车'], [/紧急/, '🆘', '紧急'], [/手册/, '📖', '手册']
]; const match = rules.find(([pattern]) => pattern.test(category)); return match ? { icon: match[1], short: match[2] } : { icon: '✨', short: category.replace(/^[一二三四五六七八九十]+[，、.]?/, '').replace(/[|@&（(].*$/, '').trim().slice(0, 2) || '推荐' }; }
function stableNumber(value = '') { let hash = 2166136261; for (const char of String(value)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619); return hash >>> 0; }
function clusterCenter(category) { const index = Math.max(0, data?.categories?.indexOf(category) || 0), ring = index < 1 ? 0 : index < 7 ? 1 : index < 19 ? 2 : 3, position = ring ? index - (ring === 1 ? 1 : ring === 2 ? 7 : 19) : 0, total = [1, 6, 12, 8][ring], angle = (position / total * Math.PI * 2) - Math.PI / 2, radius = [0, 2.05, 4.15, 6.1][ring]; return { lng: 101 + Math.cos(angle) * radius, lat: 14 + Math.sin(angle) * radius * .86 }; }
function displayLocation(item) { return item.location; } // 平面地图：所有地点落在真实经纬度上，不再使用球形聚簇偏移

async function api(url, options) { const response = await fetch(url, options); const body = await response.json().catch(() => ({})); if (!response.ok) throw Object.assign(new Error(body.error || '请求失败'), { status: response.status, retry: body.retryAfter, duplicate: body.duplicate, item: body.item }); return body; }
function remembered() { try { return JSON.parse(localStorage.getItem(rememberedKey) || '[]'); } catch { return []; } }
function rememberUser(user) { const list = remembered().filter(x => x.id !== user.id); list.unshift({ id: user.id, name: user.name }); localStorage.setItem(rememberedKey, JSON.stringify(list.slice(0, 8))); renderRemembered(); }
function renderRemembered() { const list = remembered(), select = $('#rememberedUsers'), input = $('#loginUser'); if (!list.length) { select.hidden = true; return; } select.hidden = false; select.innerHTML = `<option value="">${esc(t('remembered'))}</option>${list.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}<option value="__other">${esc(t('otherName'))}</option>`; select.onchange = () => { if (select.value === '__other') { input.value = ''; input.focus(); } else if (select.value) input.value = select.value; }; if (!input.value) { select.value = list[0].id; input.value = list[0].id; } }
function switchAuth(mode) { const register = mode === 'register'; $('#loginTab').classList.toggle('active', !register); $('#registerTab').classList.toggle('active', register); $('#loginForm').hidden = register; $('#registerForm').hidden = !register; }
async function boot() { renderRemembered(); try { const session = await api('/api/session'); currentUser = session.user; rememberUser(currentUser); await showApp(); } catch { $('#login').hidden = false; } }
function updateUserSummary() { $('#currentName').textContent = currentUser.name; $('#avatar').textContent = currentUser.name.slice(0, 1).toUpperCase(); $('#adminButton').hidden = !(currentUser.admin || currentUser.coFounder); const remaining = Math.max(0, 6 - Math.floor(Number(currentUser.stars || 0) / 5)); $('#starSummary').innerHTML = `<strong>★ ${Number(currentUser.stars || 0)} ${esc(t('stars'))}</strong><span>${currentUser.coFounder ? esc(t('coFounder')) : currentUser.coAdmin ? esc(t('coAdmin')) : esc(t('starsToAdmin', { count: remaining }))}</span>`; }
async function showApp() { $('#login').hidden = true; $('#app').hidden = false; initGuideBarSticky(); updateUserSummary(); data = await api('/api/places'); $('#updated').textContent = data.source.lastEdited ? `${t('updated')} ${new Date(data.source.lastEdited).toLocaleDateString(language === 'zh' ? 'zh-CN' : language)}` : ''; renderCategories(); renderGuideControls(); initGlobe(); render(); watchPlaces(); }

$('#loginTab').onclick = () => switchAuth('login'); $('#registerTab').onclick = () => switchAuth('register');
document.querySelectorAll('.language-select').forEach(select => select.onchange = () => { language = select.value; localStorage.setItem('cm-language', language); applyLanguage(); if ($('#adminDialog').open) openAdmin(); });
$('#loginForm').addEventListener('submit', async event => { event.preventDefault(); $('#loginError').textContent = ''; try { const result = await api('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user: $('#loginUser').value.trim(), pin: $('#loginPin').value }) }); currentUser = result.user; rememberUser(currentUser); await showApp(); } catch (error) { $('#loginError').textContent = error.message + (error.retry ? `（${error.retry} 秒）` : ''); } });
$('#registerForm').addEventListener('submit', async event => { event.preventDefault(); $('#registerError').textContent = ''; try { const name = $('#registerName').value.trim(); const result = await api('/api/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user: name, name, pin: $('#registerPin').value, code: $('#registerCode').value.trim() }) }); currentUser = result.user; rememberUser(currentUser); await showApp(); } catch (error) { $('#registerError').textContent = error.message + (error.retry ? `（${error.retry} 秒）` : ''); } });
$('#userMenuButton').onclick = () => { const menu = $('#userMenu'); menu.hidden = !menu.hidden; $('#userMenuButton').setAttribute('aria-expanded', String(!menu.hidden)); };
document.addEventListener('click', event => { if (!event.target.closest('.user-menu')) { $('#userMenu').hidden = true; $('#userMenuButton').setAttribute('aria-expanded', 'false'); } });
$('#logout').onclick = async () => { await api('/api/logout', { method: 'POST' }); location.reload(); };

function shareCategories() { return data.categories; }
function openShare() { $('#userMenu').hidden = true; const reasons = ['必吃', '朋友推荐', '环境好', '性价比', '适合约会', '适合办公', '亲子', '看日落', '自然', '隐藏宝藏']; $('#shareBody').innerHTML = `<p class="detail-tag">COMMUNITY PICKS</p><h2 class="detail-title">${esc(t('shareTitle'))}</h2><p class="share-lead">${esc(t('shareLead'))}</p><form id="shareForm" class="share-form"><label><b>${esc(t('mapsAddress'))} *</b><small>${esc(t('mapsHint'))}</small><input id="shareMaps" type="url" inputmode="url" required placeholder="https://maps.app.goo.gl/..."><p id="duplicateCheck" class="share-lead" hidden></p></label><label><b>${esc(t('botPlaceName'))}</b><small>${esc(t('botPlaceNameHint'))}</small><input id="sharePlaceName" maxlength="120" placeholder="${esc(t('botPlaceNamePlaceholder'))}"></label><label><b>${esc(t('reasonTag'))} *</b><small>${esc(t('reasonHint'))}</small><select id="shareReason" required>${reasons.map(value => `<option value="${esc(value)}">${esc(value)}</option>`).join('')}<option value="__custom">${esc(t('customOption'))}</option></select><input id="customReason" maxlength="8" hidden placeholder="${esc(t('customReason'))}"></label><label><b>${esc(t('category'))} *</b><small>${esc(t('categoryHint'))}</small><select id="shareCategory" required>${shareCategories().map(value => `<option value="${esc(value)}">${esc(value)}</option>`).join('')}</select><input id="customCategory" maxlength="4" hidden placeholder="${esc(t('customCategory'))}"></label><label><b>${esc(t('showName'))} *</b><small>${esc(t('showNameHint'))}</small><select id="sharePublic"><option value="yes">${esc(t('yesPublic'))}</option><option value="no">${esc(t('noPrivate'))}</option></select></label><label>搜索标签（可选）<small>和上面的推荐原因、分类分开。最多五个，每个最多五个字，分开填写。</small>${labelFields()}</label>${photoEditorMarkup('shareEdit')}<label><b>${esc(t('details'))}</b><small>${esc(t('detailsHint'))}</small><textarea id="shareDescription" maxlength="500" rows="5"></textarea></label><button id="submitShare" class="primary" type="submit">${esc(t('submitShare'))}</button><p id="shareError" class="error" role="alert"></p><p id="shareResult" class="share-result" hidden></p></form>`; $('#shareDialog').showModal(); const toggleCustom = (select, input) => { input.hidden = select.value !== '__custom'; input.required = select.value === '__custom'; if (!input.hidden) input.focus(); }; $('#shareReason').onchange = () => toggleCustom($('#shareReason'), $('#customReason')); $('#shareCategory').onchange = () => toggleCustom($('#shareCategory'), $('#customCategory')); const photoState = attachPhotoEditor({}, $('#shareForm')); $('#shareForm').onsubmit = event => submitContribution(event, photoState); let duplicateTimer; $('#shareMaps').oninput = () => { const node = $('#duplicateCheck'); node.hidden = true; node.innerHTML = ''; clearTimeout(duplicateTimer); const value = $('#shareMaps').value.trim(); if (!/^https?:\/\//i.test(value)) return; duplicateTimer = setTimeout(async () => { try { node.hidden = false; node.textContent = t('checkingDuplicate'); const result = await api(`/api/places/duplicate?mapsUrl=${encodeURIComponent(value)}`); if (result.duplicate) { node.innerHTML = `<b>${esc(t('duplicateTitle'))}</b> · ${esc(result.item.linkName || result.item.displayName || result.item.category)}<br><button type="button" class="primary" data-open-original="${esc(result.item.id)}">${esc(t('openOriginal'))}</button>`;  } else { node.textContent = t('noDuplicate'); } } catch { node.hidden = true; } }, 500); }; }
function compressPhoto(file, maxDimension = 1400, quality = .82) { return new Promise((resolve, reject) => { const image = new Image(), reader = new FileReader(); reader.onerror = reject; reader.onload = () => { image.onload = () => { const scale = Math.min(1, maxDimension / Math.max(image.width, image.height)), canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(image.width * scale)); canvas.height = Math.max(1, Math.round(image.height * scale)); canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height); resolve(canvas.toDataURL('image/jpeg', quality)); }; image.onerror = reject; image.src = reader.result; }; reader.readAsDataURL(file); }); }
async function submitContribution(event, photoState) { event.preventDefault(); if (photoState.uploading) return; const button = $('#submitShare'), error = $('#shareError'); error.textContent = ''; button.disabled = true; button.textContent = '…'; try { const labels = readLabels(event.currentTarget), photos = photoState.photos, coverIndex = Math.max(0, photos.indexOf(photoState.cover)), reasonTag = $('#shareReason').value === '__custom' ? $('#customReason').value.trim() : $('#shareReason').value, category = $('#shareCategory').value === '__custom' ? $('#customCategory').value.trim() : $('#shareCategory').value, result = await api('/api/contributions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mapsUrl: $('#shareMaps').value.trim(), placeName: $('#sharePlaceName').value.trim(), reasonTag, category, showSharer: $('#sharePublic').value === 'yes', description: $('#shareDescription').value.trim(), labels, photos, coverIndex }) }); currentUser = result.user; updateUserSummary(); data = await api('/api/places'); leaveFocus(true); const node = $('#shareResult'); node.hidden = false; node.textContent = `${t('shareSuccess')}${result.promoted ? ` ${t('sharePromoted')}` : ''}`; $('#shareForm').reset(); button.hidden = true; } catch (err) { error.textContent = err.message; if (err.duplicate && err.item) { const node = $('#duplicateCheck'); if (node) { node.hidden = false; node.innerHTML = `<b>${esc(t('duplicateTitle'))}</b> · ${esc(err.item.linkName || err.item.displayName || err.item.category)}<br><button type="button" class="primary" data-open-original="${esc(err.item.id)}">${esc(t('openOriginal'))}</button>`; } } button.disabled = false; button.textContent = t('submitShare'); } }
$('#shareButton').onclick = openShare; $('#closeShare').onclick = () => $('#shareDialog').close(); $('#shareDialog').onclick = event => { if (event.target === $('#shareDialog')) $('#shareDialog').close(); };

/* v25 — public share link (no login required on the receiving end) */
async function openPublicShare(id) {
  const dialog = $('#publicShareDialog'), body = $('#publicShareBody');
  dialog.showModal();
  body.innerHTML = `<p class="detail-tag">PUBLIC LINK</p><h2 class="detail-title">${esc(t('sharePublicTitle'))}</h2><p class="public-share-lead">${esc(t('sharePublicLead'))}</p><p class="loading">${esc(t('sharePreparing'))}</p>`;
  try {
    const result = await api(`/api/places/${encodeURIComponent(id)}/share`, { method: 'POST' });
    const url = result.url;
    body.innerHTML = `<p class="detail-tag">PUBLIC LINK</p><h2 class="detail-title">${esc(t('sharePublicTitle'))}</h2><p class="public-share-lead">${esc(t('sharePublicLead'))}</p><div class="share-url-box"><input id="publicShareUrl" readonly value="${esc(url)}" aria-label="Public share URL"><button type="button" id="copyPublicShare">${esc(t('shareCopy'))}</button></div><div class="share-options"><button type="button" class="primary-share" id="systemShare">${esc(t('shareSystem'))}</button><button type="button" id="wechatShare">${esc(t('shareWechat'))}</button><button type="button" id="openPublicShare">${esc(t('shareOpen'))}</button></div><p class="wechat-hint">${esc(t('shareWechatHint'))}</p><p class="app-version">${esc(t('sharePrivacy'))}</p>`;
    $('#copyPublicShare').onclick = () => copyText(url, $('#copyPublicShare'));
    $('#openPublicShare').onclick = () => window.open(url, '_blank', 'noopener');
    $('#wechatShare').onclick = () => copyText(url, $('#wechatShare'));
    $('#systemShare').onclick = async () => { if (navigator.share) { try { await navigator.share({ title: result.title || '清迈生活手册', text: t('sharePrivacy'), url }); } catch {} } else { copyText(url, $('#systemShare')); $('#systemShare').textContent = t('shareNoBrowser'); } };
  } catch (error) { body.innerHTML = `<p class="detail-tag">PUBLIC LINK</p><h2 class="detail-title">${esc(t('sharePublicTitle'))}</h2><p class="error">${esc(t('shareFailed'))}</p><small>${esc(error.message || '')}</small>`; }
}
document.querySelectorAll('[data-theme-option]').forEach(button => button.onclick = () => applyTheme(button.dataset.themeOption));
$('#detailShare').onclick = () => { if ($('#detailShare').dataset.placeId) openPublicShare($('#detailShare').dataset.placeId); };
$('#closePublicShare').onclick = () => $('#publicShareDialog').close();
$('#publicShareDialog').onclick = event => { if (event.target === $('#publicShareDialog')) $('#publicShareDialog').close(); };

function categoryGlyph(category) {
  const paths = {
    美食:'M5 3v6a3 3 0 0 0 6 0V3M8 3v18M15 3v11h5V3M20 14v7',
    咖啡:'M4 7h13v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4zM17 8h2a2 2 0 0 1 0 4h-2M3 22h17',
    冷浴:'M12 3v18M4 8l16 8M4 16l16-8',
    保健:'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
    运动:'M5 7v10M19 7v10M2 10v4m20-4v4M5 12h14',
    游玩:'m3 19 6-9 4 5 3-4 5 8zM17 5h.01',
    文化:'M3 9 12 4l9 5M5 11v7m5-7v7m4-7v7m5-7v7M3 21h18',
    购物:'M4 8h16l1 13H3zM8 9V6a4 4 0 0 1 8 0v3',
    生活:'m3 10 9-7 9 7M5 9v12h14V9m-9 12v-7h4v7'
  };
  const d = paths[category];
  return typeof d === 'string' ? `<svg class="category-glyph" aria-hidden="true" viewBox="0 0 24 24"><path d="${d}"/></svg>` : '';
}
function renderCategories() { $('#categoryPanelHint').textContent = active === '全部' ? t('all') : active; const cats = ['全部', ...data.categories]; $('#categories').innerHTML = cats.map(c => `<button class="${c === active ? 'active' : ''}" data-cat="${esc(c)}">${categoryGlyph(c)}${esc(c === '全部' ? t('all') : c)}${c === active && c !== '全部' ? ' ×' : ''}</button>`).join(''); $('#categories').onclick = event => { const button = event.target.closest('[data-cat]'); if (!button) return; active = active === button.dataset.cat && active !== '全部' ? '全部' : button.dataset.cat; renderCategories(); render(); }; }
function distanceKm(a, b) { const rad = n => n * Math.PI / 180, earth = 6371, dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng); const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2; return earth * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x)); }
function filteredItems() { const query = $('#search').value.trim().toLocaleLowerCase(); let list = data.items.filter(x => (query || active === '全部' || (x.categoryNames || [x.category]).includes(active)) && matchesPlaceQuery(x, query)); if (query && query === selectedPlaceTag.toLocaleLowerCase()) return list.filter(item => item.labels?.includes(selectedPlaceTag)); if (!query && nearbyMode && userLocation) list = list.filter(x => x.location?.lat && x.location?.lng).map(x => ({ ...x, distance: distanceKm(userLocation, x.location) })).filter(x => x.distance <= nearbyRadiusKm).sort((a, b) => a.distance - b.distance);
  const focus = query ? null : guideFocusItems(); if (focus) { const byId = new Map(focus.map(x => [x.id, x.guideDistance])); list = list.filter(x => byId.has(x.id)).sort((a, b) => byId.get(a.id) - byId.get(b.id)); }
  return list; }
function pointFeature(item) { const point = displayLocation(item); return { type: 'Feature', geometry: { type: 'Point', coordinates: [Number(point.lng), Number(point.lat)] }, properties: { id: item.id, name: item.name || item.title, category: item.category, color: categoryColor(item.category) } }; }
function initGlobe() {
  if (globeMap || !window.PureVectorMap || !window.FLAT_MAP_CONFIG) return;
  globeMap = new window.PureVectorMap('globe', window.FLAT_MAP_CONFIG, window.GUIDE_CONFIG);
  flatMapReadyHook();
  globeReady = true;
  render();
  focusLocations();
  autoSnapNearestCoffee();
}

// ---------- v24 插画导览图层 + 受控自动吸附 ----------
// 顶部搜索栏是 sticky；导览控件条必须停在它下方，否则滚动后会被盖住点不到。
function initGuideBarSticky() {
  const wrap = document.querySelector('.search-wrap');
  if (!wrap) return;
  const sync = () => document.documentElement.style.setProperty('--sticky-top', `${Math.ceil(wrap.getBoundingClientRect().height)}px`);
  sync();
  if ('ResizeObserver' in window) new ResizeObserver(sync).observe(wrap);
  else window.addEventListener('resize', sync);
}
const GUIDE = () => window.GUIDE_CONFIG;
const GUIDE_RADIUS_KM = 3;
const guideLabel = obj => (obj && (obj[language] || obj.zh || obj.en)) || '';
// 只认「咖啡馆」分类或店名里明确写了 cafe/coffee 的地点。
// 不能用 title / memoryKeyword：那里常出现「古城咖啡」「宁曼咖啡」之类的区域标签，会把早午餐店误判成咖啡馆。
function isCoffee(item) {
  if (/咖啡|cafe|coffee|カフェ|คาเฟ่|กาแฟ/i.test(String(item.category || ''))) return true;
  return /\b(cafe|coffee|espresso|roastery|brew)\b|咖啡馆/i.test(String(item.name || ''));
}
function snapAnchor() { return userLocation || (window.FLAT_MAP_CONFIG?.center || { lng: 98.9853, lat: 18.7883 }); }
function nearestCoffee() {
  if (!data) return null;
  const anchor = snapAnchor();
  return data.items
    .filter(x => isCoffee(x) && Number.isFinite(Number(x.location?.lat)) && Number.isFinite(Number(x.location?.lng)))
    .map(x => ({ ...x, snapDistance: distanceKm(anchor, x.location) }))
    .sort((a, b) => a.snapDistance - b.snapDistance)[0] || null;
}
function guideFocusItems() {
  if (guideMode !== 'focus' || !guideAnchor || !data) return null;
  return data.items
    .filter(x => Number.isFinite(Number(x.location?.lat)) && Number.isFinite(Number(x.location?.lng)))
    .map(x => ({ ...x, guideDistance: distanceKm(guideAnchor, x.location) }))
    .filter(x => x.guideDistance <= GUIDE_RADIUS_KM)
    .filter(x => !guideCategory || (x.categoryNames || [x.category]).includes(guideCategory))
    .sort((a, b) => a.guideDistance - b.guideDistance);
}
function addGuideLayers() {
  // Districts, roads, river and landmarks are drawn by the local SVG renderer.
}
// 50 km 全图时插画层收起：城区文字在远缩放下会挤成一团
function syncGuideVisibility() {
  if (!globeMap) return;
  const min = GUIDE()?.snap?.guideMinZoom || 10.8;
  $('#globe')?.classList.toggle('is-overview', globeMap.getZoom() < min);
}
function renderGuideControls() {
  const select = $('#nearbyCategory'); if (!select || !data) return;
  const current = guideCategory;
  select.innerHTML = `<option value="">${esc(t('allCategories'))}</option>` + data.categories.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
  select.value = current;
  updateGuideNote();
}
function updateGuideNote() {
  const note = $('#focusNote'); if (!note) return;
  if (guideMode === 'focus' && guideAnchor) {
    const n = (guideFocusItems() || []).length;
    note.textContent = n ? t('focusRange', { n, cat: guideCategory || t('allCategories') }) : t('guideEmpty');
    note.classList.add('is-focus');
  } else {
    note.textContent = t('guideHint');
    note.classList.remove('is-focus');
  }
}
// openPreview 默认 false：吸附只负责把镜头对到最近咖啡馆，不弹出详情卡，
// 否则预览卡会盖住「古城区」这类大号地标，点具体标记才展开详情。
function enterFocus(place, category = '', openPreview = false) {
  if (!place?.location) return;
  guideMode = 'focus';
  guideAnchor = { lng: place.location.lng, lat: place.location.lat };
  guideCategory = category;
  $('#nearbyCategory').value = category;
  active = '全部'; $('#search').value = '';
  nearbyMode = false;
  $('#nearbyButton').classList.remove('active');
  $('#nearbyRadius').disabled = true;
  $('#nearbyStatus').textContent = t('nearbyHint');
  renderCategories(); setView('globe'); render(); focusLocations();
  if (openPreview) showPlacePreview(place.id);
  else { selectedPlaceId = null; $('#placePreview').hidden = true; $('#globeStage').classList.remove('has-preview'); }
  updateGuideNote();
}
function leaveFocus(toList = false) {
  guideMode = 'overview'; guideAnchor = null; guideCategory = '';
  active = '全部'; $('#search').value = '';
  $('#nearbyCategory').value = '';
  nearbyMode = false; userLocation = null;
  $('#nearbyButton').classList.remove('active');
  $('#nearbyRadius').disabled = true;
  $('#nearbyStatus').textContent = t('nearbyHint');
  renderCategories(); render(); setView(toList ? 'list' : 'globe'); focusLocations(); updateGuideNote();
}
function autoSnapNearestCoffee() {
  if (guideAutoDone || !data) return;
  guideAutoDone = true;
  const coffee = nearestCoffee();
  if (!coffee) { $('#focusNote').textContent = t('coffeeMissing'); return; }
  focusLocations();
  setTimeout(() => { if (guideMode === 'overview' && !selectedPlaceId && !$('#search').value.trim() && viewMode === 'globe') enterFocus(coffee, ''); }, 480);
}

// 平面地图：四边方向标注 + 50km 之外的地点
let outsideMarkers = [];
function flatMapReadyHook() { updateMapEdges(); }

function updateMapEdges() {
  if (!window.FLAT_MAP_CONFIG) return;
  const FM = window.FLAT_MAP_CONFIG, d = FM.directions[language] || FM.directions.zh;
  const set = (id, text) => { const el = $(id); if (el) el.textContent = text; };
  set('#edgeN', `${d.N} · ${FM.bounds.north.toFixed(4)}°`);
  set('#edgeS', `${d.S} · ${FM.bounds.south.toFixed(4)}°`);
  set('#edgeW', `${d.W} · ${FM.bounds.west.toFixed(4)}°`);
  set('#edgeE', `${d.E} · ${FM.bounds.east.toFixed(4)}°`);
  set('#flatMapNote', t('boundaryNote'));
}

function renderOutside() {
  outsideMarkers = [];
  const panel = $('#outsidePanel');
  if (!panel || !data || !window.FLAT_MAP_CONFIG) return;
  const FM = window.FLAT_MAP_CONFIG, B = FM.bounds;
  const list = data.items
    .filter(x => Number.isFinite(Number(x.location?.lat)) && Number.isFinite(Number(x.location?.lng)))
    .map(x => ({ ...x, km: distanceKm(FM.center, x.location) }))
    .filter(x => x.km > FM.halfKm)
    .sort((a, b) => b.km - a.km);
  panel.hidden = !list.length;
  $('#outsideTitle').textContent = t('outsideTitle', { n: list.length });
  $('#outsideLead').textContent = t('outsideLead');
  $('#outsideList').innerHTML = list.map(x => {
    const d = FM.directions[language] || FM.directions.zh;
    const ns = x.location.lat > FM.center.lat ? d.N : d.S;
    const ew = x.location.lng > FM.center.lng ? d.E : d.W;
    const map = x.maps?.[0];
    return `<button type="button" data-open-place="${esc(x.id)}"><strong>${esc(x.linkName || x.name || x.title)}</strong><small>${esc(ns + ew)} · ${x.km.toFixed(1)} km</small></button>${map ? '' : ''}`;
  }).join('');
}

function distanceLabel(item) { if (!userLocation || !item.location) return t('distanceHint'); const km = distanceKm(userLocation, item.location); return km < 1 ? t('distanceM', { n: Math.round(km * 1000) }) : t('distanceKm', { n: km.toFixed(1) }); }
function radiusFeature(center, radiusKm) { const coordinates = []; for (let step = 0; step <= 72; step++) { const angle = step / 72 * Math.PI * 2, latOffset = radiusKm / 111.32 * Math.sin(angle), lngOffset = radiusKm / (111.32 * Math.cos(center.lat * Math.PI / 180)) * Math.cos(angle); coordinates.push([center.lng + lngOffset, center.lat + latOffset]); } return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [coordinates] }, properties: {} }; }
function focusLocations() { if (!globeReady || !window.FLAT_MAP_CONFIG) return; const FM = window.FLAT_MAP_CONFIG, G = GUIDE(); if (guideMode === 'focus' && guideAnchor) { const zoom = window.innerWidth < 620 ? (G?.snap?.focusZoomMobile || 11.6) : (G?.snap?.focusZoom || 12.2); globeMap.easeTo({ center: [guideAnchor.lng, guideAnchor.lat], zoom, pitch: 0, bearing: 0, duration: 620 }); return; } globeMap.fitBounds([[FM.bounds.west, FM.bounds.south], [FM.bounds.east, FM.bounds.north]], { padding: 14, duration: 0 }); }
function focusNearby() { if (!globeReady || !userLocation) return; const zoom = nearbyRadiusKm <= .2 ? 15 : nearbyRadiusKm <= .5 ? 14 : nearbyRadiusKm <= .8 ? 13.5 : nearbyRadiusKm <= 1 ? 13 : nearbyRadiusKm <= 3 ? 11.5 : nearbyRadiusKm <= 5 ? 11 : 10; globeMap.easeTo({ center: [userLocation.lng, userLocation.lat], zoom, pitch: 0, duration: 850 }); }
function showPlacePreview(id, focus = false) { const item = data.items.find(x => x.id === id); if (!item) return; selectedPlaceId = id; window.__selectedMapPlace = id; globeMap?.renderPlaces?.(); const preview = $('#placePreview'), meta = categoryMeta(item.category); preview.hidden = false; $('#globeStage').classList.add('has-preview'); preview.innerHTML = `<span class="preview-category" style="--category-color:${categoryColor(item.category)}">${meta.icon} ${esc(meta.short)} · ${esc(item.category)}</span><h3>${esc(item.linkName || item.name || item.title)}</h3>${tagChips(item)}<p>${esc(item.hint && item.hint !== item.name ? item.hint : t('fullGuide'))}</p><div><strong>${esc(distanceLabel(item))}</strong><button type="button" data-open-place="${esc(item.id)}">${esc(t('openNow'))}</button></div>`; preview.dataset.openPlace = item.id; }
function renderMarkers(items) { if (!globeReady) return; globeMap.setPlaces(items.map(item => ({ ...item, location: displayLocation(item), color: categoryColor(item.category), icon: categoryMeta(item.category).icon })), id => showPlacePreview(id)); }
function scheduleAutoTour() { clearInterval(autoTourTimer); clearTimeout(autoTourDelay); }
function renderGlobe(list) {
  $('#globe')?.classList.toggle('is-focused', guideMode === 'focus');
  const located = list.filter(x => Number.isFinite(Number(x.location?.lat)) && Number.isFinite(Number(x.location?.lng))), unlocated = list.filter(x => !x.location?.lat || !x.location?.lng);
  $('#mappedCount').textContent = located.length; $('#unmappedCount').textContent = unlocated.length;
  if (globeReady) renderMarkers(located);
  if (globeReady) globeMap.setUser(userLocation, nearbyMode ? nearbyRadiusKm : 0);
  const shownCategories = [...new Set(located.flatMap(x => x.categoryNames || [x.category]))];
  $('#globeLegend').innerHTML = shownCategories.map(category => { const meta = categoryMeta(category), selected = category === active; return `<button type="button" data-legend-cat="${esc(category)}" class="${selected ? 'active' : ''}" title="${selected ? '再点一次取消筛选' : `只看${meta.short}`}"><i style="--category-color:${categoryColor(category)}">${meta.icon}</i>${esc(meta.short)}${selected ? '<b>×</b>' : ''}</button>`; }).join('');
  $('#unlocatedPanel').hidden = !unlocated.length; $('#unlocatedList').innerHTML = unlocated.slice(0, 40).map(item => `<button type="button" data-open-place="${esc(item.id)}">${esc(item.name || item.title)}<small>${esc(item.category)}</small></button>`).join('');
  if (selectedPlaceId && !list.some(x => x.id === selectedPlaceId)) { selectedPlaceId = null; $('#placePreview').hidden = true; $('#globeStage').classList.remove('has-preview'); }
  renderOutside();
}
function labelFields(values = []) {
  return `<span class="label-slots">${Array.from({ length: 5 }, (_, index) =>
    `<input data-place-label aria-label="标签 ${index + 1}" placeholder="标签 ${index + 1}" value="${esc(values[index] || '')}">`
  ).join('')}</span>`;
}
function readLabels(form) {
  const labels = [...form.querySelectorAll('[data-place-label]')].map(field => field.value.trim()).filter(Boolean);
  if (labels.length > 5 || labels.some(label => Array.from(label).length > 5)) throw new Error('最多五个标签，每个最多五个字');
  return [...new Set(labels)];
}
async function removePlace(id) {
  const item = data.items.find(place => place.id === id);
  if (!item || !confirm(`删除「${item.linkName || item.name}」？它将从首页、地图、搜索及公开分享中移除。`)) return;
  const button = $('#removePlaceButton');
  button.disabled = true;
  try {
    await api('/api/places/' + encodeURIComponent(id), { method: 'DELETE' });
    data = { ...data, items: data.items.filter(place => place.id !== id) };
    $('#detail').close();
    render();
  } catch (error) {
    $('#placeEditError').textContent = error.message;
    button.disabled = false;
  }
}
function tagChips(item) {
  const labels = item.labels || [];
  if (!labels.length) return '';
  return `<div class="tag-chips">${labels.map(label => {
    const color = Array.from(label).reduce((hash, char) => (hash * 31 + char.codePointAt(0)) >>> 0, 0) % 8;
    return `<button type="button" class="place-tag tag-color-${color}" data-place-tag="${esc(label)}">${esc(label)}</button>`;
  }).join('')}</div>`;
}
function photoEditorMarkup(prefix = 'edit') {
  return `<fieldset class="edit-photo-panel"><legend>地点照片</legend><p id="${prefix}PhotoCount"></p><ol id="${prefix}PhotoList"></ol><label>从设备添加图片<input id="${prefix}PhotoFiles" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/heic,image/heif" multiple></label><label>或添加 HTTPS 图片地址<input id="${prefix}PhotoUrl" type="text" inputmode="url"></label><button id="${prefix}PhotoAddUrl" type="button">添加链接</button><p id="${prefix}PhotoError" class="error" aria-live="polite"></p></fieldset>`;
}
function cardPhoto(item) {
  const sources = [...new Set([item.cover, ...ownPhotos(item).map(photo => photo.src), ...(item.photoSuggestions || [])].filter(Boolean))];
  if (!sources.length) return '';
  return `<img data-place-image class="card-cover" src="${esc(sources[0])}" data-alternatives="${esc(JSON.stringify(sources.slice(1)))}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
}
function renderList(list) { const canEdit = !!(currentUser?.admin || currentUser?.coAdmin || currentUser?.coFounder); $('#cards').innerHTML = list.map(item => `<article class="card" data-open-place="${esc(item.id)}" tabindex="0">${cardPhoto(item)}<div class="card-body"><h2>${esc(item.linkName || item.name || item.title)}</h2>${tagChips(item)}${photoCredits(item)}${item.community ? `<small class="contributor-line">${esc(item.contributor?.name ? t('sharedBy', { name: item.contributor.name }) : t('friendShared'))}</small>` : ''}<p>${esc(item.memoryKeyword || (item.hint && item.hint !== item.name ? item.hint : item.description) || t('fullGuide'))}</p><div class="meta"><span>${esc(distanceLabel(item))}</span>${canEdit ? `<button type="button" class="card-edit-button" data-edit-place="${esc(item.id)}" title="${esc(t('editPlace'))}">✎ ${esc(t('editPlace'))}</button>` : `<span>${esc(t('viewDetail'))}</span>`}</div></div></article>`).join(''); }
function setView(mode) { viewMode = mode === 'list' ? 'list' : 'globe'; localStorage.setItem('cm-view-mode', viewMode); $('#globeView').hidden = viewMode !== 'globe'; $('#guideBar').hidden = viewMode !== 'globe'; $('#listView').hidden = viewMode !== 'list'; document.querySelectorAll('[data-view]').forEach(button => { const selected = button.dataset.view === viewMode; button.classList.toggle('active', selected); button.setAttribute('aria-pressed', String(selected)); }); if (viewMode === 'globe') { $('#cards').replaceChildren(); setTimeout(() => globeMap?.resize(), 40); } else { renderList(filteredItems()); clearInterval(autoTourTimer); clearTimeout(autoTourDelay); } }
function render() { renderRecentPlaces(); const list = filteredItems(); $('#count').textContent = list.length; renderGlobe(list); if (viewMode === 'list') renderList(list); else $('#cards').replaceChildren(); setView(viewMode); scheduleAutoTour(); updateGuideNote(); $('#empty').hidden = !!list.length; }
document.querySelector('.view-switch').onclick = event => { const button = event.target.closest('[data-view]'); if (button) setView(button.dataset.view); };
$('#recenterGlobe').onclick = () => { const button = $('#recenterGlobe'); button.classList.remove('rebounding'); void button.offsetWidth; button.classList.add('rebounding'); setTimeout(() => button.classList.remove('rebounding'), 900); if (guideMode === 'focus') { guideMode = 'overview'; guideAnchor = null; guideCategory = ''; $('#nearbyCategory').value = ''; render(); } focusLocations(); };
$('#backToList').onclick = () => leaveFocus(true);
$('#snapCoffee').onclick = () => { const coffee = nearestCoffee(); if (coffee) enterFocus(coffee, $('#nearbyCategory').value || ''); else { $('#focusNote').textContent = t('coffeeMissing'); } };
$('#nearbyCategory').onchange = event => {
  const category = event.target.value;
  if (!guideAnchor) { const coffee = nearestCoffee(); if (coffee) { enterFocus(coffee, category); return; } }
  guideCategory = category; render(); updateGuideNote();
};
function setAppHeight() { document.documentElement.style.setProperty('--app-height', `${window.innerHeight}px`); }
const isIOS = /iP(ad|hone|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
async function leaveFullscreen() { const stage = $('#globeStage'); if (document.fullscreenElement) await document.exitFullscreen(); stage.classList.remove('pseudo-fullscreen'); document.body.classList.remove('map-fullscreen'); $('#fullscreenGlobe').innerHTML = `<span>⛶</span> ${esc(t('fullscreen'))}`; setTimeout(() => globeMap?.resize(), 120); }
$('#fullscreenGlobe').onclick = async () => { const stage = $('#globeStage'); if (document.fullscreenElement || stage.classList.contains('pseudo-fullscreen')) return leaveFullscreen(); setAppHeight(); if (isIOS || !document.fullscreenEnabled || !stage.requestFullscreen) { stage.classList.add('pseudo-fullscreen'); document.body.classList.add('map-fullscreen'); } else { try { await stage.requestFullscreen(); } catch { stage.classList.add('pseudo-fullscreen'); document.body.classList.add('map-fullscreen'); } } setTimeout(() => globeMap?.resize(), 120); };
$('#exitFullscreen').onclick = leaveFullscreen;
document.addEventListener('fullscreenchange', () => { const full = !!document.fullscreenElement; $('#fullscreenGlobe').innerHTML = full ? `<span>×</span> ${esc(t('exitFullscreen'))}` : `<span>⛶</span> ${esc(t('fullscreen'))}`; if (!full) { $('#globeStage').classList.remove('pseudo-fullscreen'); document.body.classList.remove('map-fullscreen'); } setTimeout(() => globeMap?.resize(), 120); });
window.addEventListener('resize', () => { if ($('#globeStage').classList.contains('pseudo-fullscreen')) { setAppHeight(); globeMap?.resize(); } });
function submitSearch() { if ($('#search').value.trim()) setView('list'); render(); $('#listView').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
$('#search').addEventListener('input', () => { selectedPlaceTag = ''; render(); }); $('#search').addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); submitSearch(); } }); $('#searchSubmit').onclick = submitSearch; $('#quick').onclick = event => { if (!event.target.dataset.q) return; selectedPlaceTag = ''; $('#search').value = event.target.dataset.q; render(); };
function radiusLabel() { const meters = Number($('#nearbyRadius').value) * 1000; if (meters < 1000) return language === 'zh' ? `${meters} 米` : language === 'th' ? `${meters} ม.` : `${meters} m`; const km = meters / 1000; return language === 'zh' ? `${km} 公里` : language === 'th' ? `${km} กม.` : `${km} km`; }
function updateNearbyStatus() { $('#nearbyStatus').textContent = t('nearbyCount', { range: radiusLabel(), count: filteredItems().length }); }
$('#nearbyRadius').onchange = event => { nearbyRadiusKm = Number(event.target.value); if (nearbyMode) { render(); updateNearbyStatus(); focusNearby(); } };
$('#nearbyButton').onclick = () => { if (nearbyMode) { nearbyMode = false; userLocation = null; $('#nearbyButton').classList.remove('active'); $('#nearbyRadius').disabled = true; $('#nearbyStatus').textContent = t('nearbyHint'); render(); focusLocations(); return; } if (!navigator.geolocation) { $('#nearbyStatus').textContent = t('locationUnsupported'); return; } $('#nearbyStatus').textContent = t('locating'); navigator.geolocation.getCurrentPosition(position => { userLocation = { lat: position.coords.latitude, lng: position.coords.longitude }; nearbyMode = true; guideMode = 'overview'; guideAnchor = null; guideCategory = ''; $('#nearbyCategory').value = ''; nearbyRadiusKm = Number($('#nearbyRadius').value); $('#nearbyButton').classList.add('active'); $('#nearbyRadius').disabled = false; const count = data.items.filter(x => x.location?.lat && x.location?.lng).length; if (count) { render(); updateNearbyStatus(); focusNearby(); } else { $('#nearbyStatus').textContent = t('coordinatesMissing'); render(); } }, error => { $('#nearbyStatus').textContent = error.code === 1 ? t('locationDenied') : t('locationFailed'); }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 300000 }); };
document.addEventListener('keydown', event => { if ((event.metaKey || event.ctrlKey) && event.key === 'k') { event.preventDefault(); $('#search').focus(); } if (event.key === 'Escape') { if ($('#detail').open) $('#detail').close(); if ($('#publicShareDialog').open) $('#publicShareDialog').close(); if ($('#adminDialog').open) $('#adminDialog').close(); } });

function renderBlock(block) { if (block.type === 'image') return `<figure><img src="${esc(block.src)}" alt="${esc(block.caption || '地点照片')}">${block.caption ? `<figcaption>${esc(block.caption)}</figcaption>` : ''}</figure>`; if (block.type === 'divider') return '<hr>'; if (block.type === 'heading') return `<h${Math.min(4, (block.level || 2) + 1)}>${esc(block.text)}</h${Math.min(4, (block.level || 2) + 1)}>`; if (block.type === 'bullet' || block.type === 'number') return `<div class="manual-list"><span>${block.type === 'bullet' ? '•' : '—'}</span><p>${esc(block.text)}</p></div>`; if (block.type === 'todo') return `<p class="manual-todo">${block.checked ? '✓' : '○'} ${esc(block.text)}</p>`; if (block.type === 'quote' || block.type === 'callout') return `<blockquote>${esc(block.text)}</blockquote>`; if (block.type === 'code') return `<pre><code>${esc(block.text)}</code></pre>`; if (block.url) return `<a class="link-card" href="${esc(block.url)}" target="_blank" rel="noreferrer"><span>相关链接</span><strong>${esc(block.text)}</strong><b>↗</b></a>`; return `<p>${esc(block.text)}</p>`; }
function ownPhotos(item) {
  const originals = [{ src: item.cover, caption: '' }, ...(item.images || [])].filter(photo => photo.src);
  const ordered = item.photoOrder?.map(src => originals.find(photo => photo.src === src) || { src }) ?? originals;
  return [...new Map(ordered.map(photo => [photo.src, photo])).values()].slice(0, 5);
}

function attachPhotoEditor(item, form = $('#placeEditForm')) {
  const field = selector => form.querySelector(form.id === 'shareForm' ? selector.replace('#edit', '#shareEdit') : selector);
  const list = field('#editPhotoList'), picker = field('#editPhotoFiles');
  const panelError = field('#editPhotoError');
  const count = field('#editPhotoCount'), addUrl = field('#editPhotoAddUrl'), urlInput = field('#editPhotoUrl');
  const existing = ownPhotos(item).map(photo => photo.src);
  const suggestions = [...new Set(item.photoSuggestions || [])].filter(src => !existing.includes(src));
  const photos = [...existing, ...suggestions.slice(0, Math.max(0, 2 - existing.length))];
  const state = { photos, cover: item.cover || photos[0], changed: false };
  const sync = () => {
    count.textContent = `${state.photos.length} / 5 · 建议 2 张`;
    picker.disabled = state.uploading || state.photos.length >= 5;
    addUrl.disabled = picker.disabled;
    list.innerHTML = state.photos.map((src, index) => `
      <li>
        <img src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer">
        <div class="edit-photo-controls">
          <span>第 ${index + 1} 张${src === state.cover ? ' · 首页封面' : ''}</span>
          <button type="button" data-photo-action="cover" data-index="${index}" ${src === state.cover ? 'disabled' : ''}>设为封面</button>
          <button type="button" data-photo-action="up" data-index="${index}" ${index === 0 ? 'disabled' : ''}>上移</button>
          <button type="button" data-photo-action="down" data-index="${index}" ${index === state.photos.length - 1 ? 'disabled' : ''}>下移</button>
          <button type="button" data-photo-action="remove" data-index="${index}">移除</button>
        </div>
      </li>`).join('');
    if (!state.photos.length) list.innerHTML = '<li class="muted">暂无照片，可先添加两张。</li>';
  };
  const add = src => {
    if (state.photos.includes(src)) throw new Error('这张照片已添加');
    state.photos.push(src);
    state.cover ||= src;
    state.changed = true;
    sync();
  };
  list.onclick = event => {
    const button = event.target.closest('[data-photo-action]');
    if (!button) return;
    const index = Number(button.dataset.index), src = state.photos[index];
    const action = button.dataset.photoAction;
    if (action === 'cover') state.cover = src;
    else if (action === 'remove') {
      state.photos.splice(index, 1);
      if (state.cover === src) state.cover = state.photos[0];
    } else {
      const next = action === 'up' ? index - 1 : index + 1;
      [state.photos[index], state.photos[next]] = [state.photos[next], src];
    }
    state.changed = true;
    sync();
  };
  picker.onchange = async () => {
    panelError.textContent = '';
    const files = [...picker.files];
    picker.value = '';
    if (state.photos.length + files.length > 5) { panelError.textContent = '每个地点最多五张照片'; return; }
    const save = form.querySelector('[type="submit"]');
    state.uploading = true;
    picker.disabled = save.disabled = true;
    try {
      for (const file of files) {
        let encoded = await compressPhoto(file, 1050, .7);
        if (encoded.length > 340000) encoded = await compressPhoto(file, 700, .58);
        if (encoded.length > 340000) throw new Error('照片过大，请选用较小的图片');
        if (!form.isConnected) return;
        add(encoded);
      }
    } catch (error) { panelError.textContent = error.message || '无法读取图片'; }
    finally { state.uploading = false; save.disabled = false; sync(); }
  };
  addUrl.onclick = async () => {
    const field = urlInput;
    panelError.textContent = '';
    if (state.uploading || state.photos.length >= 5) return;
    try {
      const url = new URL(field.value.trim());
      if (url.protocol !== 'https:' || url.username || url.password) throw new Error('请输入有效的 HTTPS 图片地址');
      const googleSource = googlePhotoSource(url.href);
      if (!googleSource && isGoogleMapsPage(url.href)) throw new Error('这是 Google 地图页面链接。请在照片上选择「复制图片地址」。');
      const source = googleSource || url.href;
      {
        const save = form.querySelector('[type="submit"]');
        state.uploading = picker.disabled = addUrl.disabled = save.disabled = true;
        try {
          const image = new Image();
          image.referrerPolicy = 'no-referrer';
          image.src = source;
          let timeout;
          try {
            await Promise.race([image.decode(), new Promise((_, reject) => {
              timeout = setTimeout(() => reject(new Error()), 8000);
            })]);
          } catch {
            throw new Error('浏览器无法读取这张图片。请复制可公开打开的图片地址，或从设备上传。');
          } finally {
            clearTimeout(timeout);
          }
        } finally {
          state.uploading = false;
          save.disabled = false;
          sync();
        }
      }
      if (!form.isConnected) return;
      add(source);
      field.value = '';
    } catch (error) { panelError.textContent = error.message; }
  };
  sync();
  return state;
}
function galleryHtml(photos, heading) { if (!photos.length) return ''; return `<section class="photo-section"><h3>${esc(heading)}</h3><div class="gallery">${photos.map(photo => `<figure><img data-place-image src="${esc(photo.src)}" alt="${esc(photo.alt || heading)}" loading="lazy" decoding="async" referrerpolicy="no-referrer">${photo.caption ? `<figcaption>${esc(photo.caption)}</figcaption>` : ''}</figure>`).join('')}</div></section>`; }
function hoursHtml(place) { const lines = place.currentOpeningHours?.weekdayDescriptions || place.regularOpeningHours?.weekdayDescriptions || []; if (!lines.length) return ''; const closed = lines.filter(line => /closed|休息|ปิด/i.test(line)); return `<div class="fact fact-wide"><span>${esc(t('hours'))}</span><ul>${lines.map(line => `<li class="${/closed|休息|ปิด/i.test(line) ? 'closed' : ''}">${esc(line)}</li>`).join('')}</ul>${closed.length ? `<b>${esc(t('closedDay'))}：${esc(closed.join(' · '))}</b>` : ''}</div>`; }
function factsHtml(place) { const phone = place.internationalPhoneNumber || place.nationalPhoneNumber; let websiteLabel = t('notReservable'); if (place.websiteUri) { try { websiteLabel = place.reservable ? t('reservable') : new URL(place.websiteUri).hostname; } catch { websiteLabel = t('website'); } } return `<section class="place-facts"><h3>${esc(t('keyInfo'))}</h3><div class="facts-grid">${hoursHtml(place)}${phone ? `<a class="fact" href="tel:${esc(phone)}"><span>${esc(t('phone'))}</span><strong>${esc(phone)}</strong></a>` : ''}${place.websiteUri ? `<a class="fact" href="${esc(place.websiteUri)}" target="_blank" rel="noreferrer"><span>${esc(t('website'))}</span><strong>${esc(websiteLabel)}</strong></a>` : `<div class="fact"><span>${esc(t('website'))}</span><strong>${esc(websiteLabel)}</strong></div>`}</div><p class="maps-attribution">${esc(t('mapsSource'))}</p></section>`; }
function googleGallery(place) { const photos = (place.photos || []).slice(0, 3); if (!photos.length) return ''; return `<section class="photo-section"><h3>${esc(t('googlePhotos'))}</h3><div class="gallery">${photos.map(photo => { const author = photo.authorAttributions?.[0], source = photo.googleMapsUri || place.googleMapsUri || '#', src = photo.url || `/api/place-photo?name=${encodeURIComponent(photo.name)}`; return `<figure><img data-place-image src="${esc(src)}" alt="${esc(place.displayName?.text || '')}" loading="lazy" decoding="async" referrerpolicy="no-referrer"><figcaption>${author?.photoUri ? `<a href="${esc(author.photoUri)}" target="_blank" rel="noreferrer">${esc(author.displayName || 'Google Maps')}</a> · ` : ''}<a href="${esc(source)}" target="_blank" rel="noreferrer">${esc(t('photoSource'))}</a></figcaption></figure>`; }).join('')}</div></section>`; }
async function loadLivePlace(item, useGooglePhotos) {
  const container = $('#livePlaceInfo'), bottom = $('#bottomPhotos');
  if (!container) return;
  const pending = () => {
    if (container.isConnected) container.innerHTML = `<p class="live-pending">${esc(t('googleInfoPending'))}</p>`;
  };
  try {
    const live = await api(`/api/places/${encodeURIComponent(item.id)}/live?language=${language === 'zh' ? 'zh-CN' : language}`);
    if (!container.isConnected) return;
    if (!live.available) return pending();
    container.innerHTML = factsHtml(live.place);
    if (!useGooglePhotos || !bottom?.isConnected) return;
    const own = ownPhotos(item);
    const seen = new Set(own.map(photo => photo.src));
    const photos = (live.place.photos || []).filter(photo => {
      const key = photo.url || photo.name;
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 2 - own.length);
    bottom.insertAdjacentHTML('beforeend', googleGallery({ ...live.place, photos }));
  } catch { pending(); }
}
function maintainedFacts(item) { const c = item.contact || {}; if (!c.phone && !c.website && !c.openingHours?.length) return ''; return factsHtml({ nationalPhoneNumber:c.phone, websiteUri:c.website, regularOpeningHours:{ weekdayDescriptions:c.openingHours || [] } }).replace(t('mapsSource'), language === 'zh' ? '社区维护资料' : 'Community maintained'); }
function photoCredits(item) {
  return (item.photoCredits || []).filter(credit => /^https:\/\//i.test(credit.source) && /^https:\/\//i.test(credit.license))
    .map(credit => `<small class="muted">照片：<a href="${esc(credit.source)}" target="_blank" rel="noreferrer">${esc(credit.author)}</a> · <a href="${esc(credit.license)}" target="_blank" rel="noreferrer">CC BY-SA 4.0</a></small>`).join('');
}
function relatedPlaceLinks(item) {
  const links = (item.relatedPlaceIds || []).map(id => data.items.find(place => place.id === id)).filter(Boolean);
  if (!links.length) return '';
  return `<section class="link-section"><h3>相关地点</h3>${links.map(place =>
    `<button class="link-card" type="button" data-open-place="${esc(place.id)}"><strong>${esc(place.linkName || place.name)}</strong><b>↗</b></button>`).join('')}</section>`;
}
function sourceNotes(item) {
  if (!item.sourceNotes) return '';
  const blocks = (item.sourceNotes.blocks || []).filter(block => block.type !== 'image');
  const body = blocks.length ? blocks.map(renderBlock).join('') : item.sourceNotes.description ? `<p>${esc(item.sourceNotes.description)}</p>` : '';
  return body ? `<details class="manual-content"><summary>原始备注</summary>${body}</details>` : '';
}
function openCard(id) { const item = data.items.find(x => x.id === id); if (!item) return; const map = item.maps?.[0], textBlocks = (item.blocks || []).filter(block => block.type !== 'image'), blocks = textBlocks.length ? textBlocks.map(renderBlock).join('') : `<p>${esc(item.description || t('fullGuide'))}</p>`, photos = ownPhotos(item); const normalizedLinks = (item.links || []).map(link => typeof link === 'string' ? { url: link, text: '相关链接' } : link).filter(link => /^https?:\/\//.test(link?.url || '') && !(item.maps || []).includes(link.url) && !/notion\.(site|so)|notion\.com/i.test(link.url)); const related = language === 'zh' ? '相关链接' : language === 'th' ? 'ลิงก์ที่เกี่ยวข้อง' : 'Related link', resources = language === 'zh' ? '相关资料' : language === 'th' ? 'ข้อมูลเพิ่มเติม' : 'More information', google = language === 'zh' ? '在 Google 地图打开' : language === 'th' ? 'เปิดใน Google Maps' : 'Open in Google Maps', contributor = item.contributor?.name ? t('sharedBy', { name: item.contributor.name }) : item.community ? t('friendShared') : ''; const links = normalizedLinks.map(link => { let label = link.text; if (!label || label === '相关链接') { try { label = new URL(link.url).hostname; } catch { label = related; } } return `<a class="link-card" href="${esc(link.url)}" target="_blank" rel="noreferrer"><span>${esc(related)}</span><strong>${esc(label)}</strong><b>↗</b></a>`; }).join(''), canEdit = currentUser?.admin || currentUser?.coAdmin || currentUser?.coFounder; $('#detailBody').innerHTML = `<h2 class="detail-title">${esc(item.linkName || item.name || item.title)}</h2>${tagChips(item)}${item.maintainedBy ? `<p class="maintained-line">${esc(t('maintainedBy',{name:item.maintainedBy}))}</p>` : ''}${contributor ? `<p class="contributor-line">${esc(contributor)}</p>` : ''}${item.memoryKeyword ? `<p class="detail-lead">${esc(item.memoryKeyword)}</p>` : ''}${maintainedFacts(item)}${item.community ? '' : `<div id="livePlaceInfo" class="live-place"><p class="loading">${esc(t('loadingInfo'))}</p></div>`}<article class="manual-content"><h3>地点备注</h3>${blocks}</article>${sourceNotes(item)}${relatedPlaceLinks(item)}${links ? `<section class="link-section"><h3>${esc(resources)}</h3>${links}</section>` : ''}<div class="actions">${canEdit ? `<button type="button" class="edit-place-button" data-edit-place="${esc(item.id)}">${esc(t('editPlace'))}</button>` : ''}${map ? `<a href="${esc(map)}" target="_blank" rel="noreferrer">${esc(item.mapNeedsReview ? '打开地图（店铺待核对）' : google)}</a>` : ''}</div><div id="bottomPhotos">${galleryHtml(photos, t('guidePhotos'))}${photoCredits(item)}</div>`; if (!$('#detail').open) $('#detail').showModal(); $('#detailShare').dataset.placeId = id; $('#detailShare').hidden = false; if (!item.community && (!item.contact?.openingHours?.length || photos.length < 2)) loadLivePlace(item, photos.length < 2); }
function openPlaceEditor(id) { const item = data.items.find(x => x.id === id); if (!item || !(currentUser?.admin || currentUser?.coAdmin || currentUser?.coFounder)) return; $('#detailBody').innerHTML = `<p class="detail-tag">COMMUNITY EDITOR</p><h2 class="detail-title">${esc(t('editPlace'))}</h2><p class="share-lead">${esc(t('editLead'))}</p><form id="placeEditForm" class="share-form editor-form"><label><b>${esc(t('displayName'))} * <span class="char-counter" data-counter="countDisplayName"></span></b><small data-i18n="editHintDisplayName">${esc(t('editHintDisplayName'))}</small><input id="editDisplayName" required value="${esc(item.linkName || item.name || item.title)}" data-count="chars" data-max="9999"></label><label><b>${esc(t('memoryLabel'))} <span class="char-counter" data-counter="countMemory"></span></b><small data-i18n="editHintMemory">${esc(t('editHintMemory'))}</small><input id="editMemory" value="${esc(item.memoryKeyword || '')}" data-count="chars" data-max="9999"></label><label><b>${esc(t('category'))} * <span class="char-counter" data-counter="countCategory"></span></b><small data-i18n="editHintCategory">${esc(t('editHintCategory'))}</small><select id="editCategory" required>${data.categories.map(category => `<option value="${esc(category)}" ${category === (item.categoryNames?.[0] || item.category) ? 'selected' : ''}>${esc(category)}</option>`).join('')}</select></label><label><b>${esc(t('tagsLabel'))}</b><small data-i18n="editHintTags">${esc(t('editHintTags'))}</small>${labelFields(item.labels)}</label><label><b>${esc(t('details'))} <span class="char-counter" data-counter="countDescription"></span></b><small data-i18n="editHintDescription">${esc(t('editHintDescription'))}</small><textarea id="editDescription" rows="6" data-count="chars" data-max="99999">${esc(item.description || item.hint || '')}</textarea></label><label><b>${esc(t('phoneLabel'))}</b><small data-i18n="editHintPhone">${esc(t('editHintPhone'))}</small><input id="editPhone" inputmode="tel" value="${esc(item.contact?.phone || '')}"></label><label><b>${esc(t('websiteLabel'))}</b><small data-i18n="editHintWebsite">${esc(t('editHintWebsite'))}</small><input id="editWebsite" type="url" value="${esc(item.contact?.website || '')}" placeholder="https://"></label><label><b>${esc(t('hoursLabel'))} <span class="char-counter" data-counter="countHours"></span></b><small data-i18n="editHintHours">${esc(t('editHintHours'))}</small><textarea id="editHours" rows="7" data-count="lines" data-max="999">${esc((item.contact?.openingHours || []).join('\n'))}</textarea></label><label><b>${esc(t('mapsAddress'))}</b><small data-i18n="editHintMaps">${esc(t('editHintMaps'))}</small><input id="editMaps" type="url" value="${esc(item.maps?.[0] || '')}"></label><label>Google Maps 店名<input id="editStoreName" required maxlength="120" value="${esc(item.name || item.displayName || item.title || '')}"></label><label>店铺地址<input id="editAddress" maxlength="240" value="${esc(item.address || '')}"></label><label>纬度<input id="editLatitude" inputmode="decimal" value="${esc(item.location?.lat ?? '')}"></label><label>经度<input id="editLongitude" inputmode="decimal" value="${esc(item.location?.lng ?? '')}"></label>${photoEditorMarkup()}${currentUser.admin || currentUser.coFounder ? '<button type="button" id="removePlaceButton" class="danger-button">删除地点</button>' : ''}<button id="savePlaceEdit" class="primary" type="submit">${esc(t('saveChanges'))}</button><p id="placeEditError" class="error"></p><p id="placeEditResult" class="share-result" hidden></p></form>`; $('#detailShare').hidden = true; if (!$('#detail').open) $('#detail').showModal(); attachEditorCounters(); if ($('#removePlaceButton')) $('#removePlaceButton').onclick = () => removePlace(id); const photos = attachPhotoEditor(item); $('#placeEditForm').onsubmit = event => savePlaceEdit(event,id,photos); }
function attachEditorCounters() {  // v26: 绑定实时字数/个数/行数计数
  const pairs = [
    ['editDisplayName','countDisplayName'], ['editMemory','countMemory'], ['editCategory','countCategory'],
    ['editDescription','countDescription'], ['editHours','countHours'], ['editPhotos','countPhotos']
  ];
  pairs.forEach(([inputId, counterId]) => {
    const input = $(`#${inputId}`), counter = $(`#placeEditForm [data-counter="${counterId}"]`);
    if (!input || !counter) return;
    const max = Number(input.dataset.max || 0), mode = input.dataset.count || 'chars';
    const count = () => mode === 'items' ? input.value.split(/[,，]/).map(x => x.trim()).filter(Boolean).length
      : mode === 'lines' ? input.value.split('\n').map(x => x.trim()).filter(Boolean).length
      : Array.from(input.value.trim()).length;
    const key = mode === 'items' ? 'counterItems' : mode === 'lines' ? 'counterLines' : 'counterChars';
    const update = () => { const n = count(); counter.textContent = t(key, { n, max }); counter.classList.toggle('over', n > max); };
    input.addEventListener('input', update);
    update();
  });
}
async function savePlaceEdit(event,id,photos) { event.preventDefault(); if (photos.uploading) return; const button=$('#savePlaceEdit'), error=$('#placeEditError'); error.textContent=''; button.disabled=true; try { const labels = readLabels(event.currentTarget); const body={ displayName:$('#editDisplayName').value.trim(), memoryKeyword:$('#editMemory').value.trim(), category:$('#editCategory').value.trim(), name:$('#editStoreName').value.trim(), address:$('#editAddress').value.trim(), latitude:$('#editLatitude').value.trim(), longitude:$('#editLongitude').value.trim(), tags:labels, description:$('#editDescription').value.trim(), phone:$('#editPhone').value.trim(), website:$('#editWebsite').value.trim(), openingHours:$('#editHours').value.split('\n').map(x=>x.trim()).filter(Boolean), mapsUrl:$('#editMaps').value.trim() }; if (photos.changed) { body.photos = photos.photos; body.coverIndex = Math.max(0, photos.photos.indexOf(photos.cover)); } await api(`/api/places/${encodeURIComponent(id)}`,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify(body)}); data=await api('/api/places'); renderCategories(); render(); $('#placeEditResult').hidden=false; $('#placeEditResult').textContent=t('savedChanges'); setTimeout(()=>openCard(id),700); } catch(err){ error.textContent=err.message; button.disabled=false; } }
document.addEventListener('click', event => { const tag = event.target.closest('[data-place-tag]'); if (tag) { $('#detail').close(); selectedPlaceTag = tag.dataset.placeTag; $('#search').value = selectedPlaceTag; submitSearch(); return; } const original = event.target.closest('[data-open-original]'); if (original) { const id = original.dataset.openOriginal; $('#shareDialog')?.close(); openCard(id); if (currentUser?.admin || currentUser?.coAdmin || currentUser?.coFounder) setTimeout(() => openPlaceEditor(id), 60); return; } const editor = event.target.closest('[data-edit-place]'); if (editor) { event.stopPropagation(); openPlaceEditor(editor.dataset.editPlace); return; } const opener = event.target.closest('[data-open-place]'); if (opener) openCard(opener.dataset.openPlace); const legend = event.target.closest('[data-legend-cat]'); if (legend) { active = active === legend.dataset.legendCat ? '全部' : legend.dataset.legendCat; renderCategories(); render(); } });
document.addEventListener('keydown', event => { const opener = event.target.closest?.('[data-open-place]'); if (opener === event.target && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); openCard(opener.dataset.openPlace); } });
$('#closeDetail').onclick = () => $('#detail').close(); $('#detail').onclick = event => { if (event.target === $('#detail')) $('#detail').close(); };

function eventLabel(event) { const labels = { zh: { login_success:'登录成功',login_failed:'登录失败',login_disabled:'停用账户尝试登录',register_success:'注册成功',register_failed:'注册失败',logout:'退出登录',user_status_changed:'用户状态调整',user_admin_changed:'管理员权限调整',registration_code_created:'创建授权码',registration_code_imported:'增补历史授权码',registration_code_revoked:'停用授权码',login_rate_limited:'登录限流',bot_place_added:'Bot 添加地点',bot_import_duplicate:'Bot 重复导入',bot_token_rotated:'Bot 令牌轮换',bot_disabled:'Bot 已停用' }, en: { login_success:'Login successful',login_failed:'Login failed',login_disabled:'Disabled login attempt',register_success:'Registration successful',register_failed:'Registration failed',logout:'Logged out',user_status_changed:'User status changed',user_admin_changed:'Administrator role changed',registration_code_created:'Access code created',registration_code_imported:'Historical access code restored',registration_code_revoked:'Access code revoked',login_rate_limited:'Login rate limited',bot_place_added:'Bot place added',bot_import_duplicate:'Bot duplicate import',bot_token_rotated:'Bot token rotated',bot_disabled:'Bot disabled' }, th: { login_success:'เข้าสู่ระบบสำเร็จ',login_failed:'เข้าสู่ระบบไม่สำเร็จ',login_disabled:'บัญชีที่ปิดพยายามเข้าสู่ระบบ',register_success:'สมัครสำเร็จ',register_failed:'สมัครไม่สำเร็จ',logout:'ออกจากระบบ',user_status_changed:'เปลี่ยนสถานะผู้ใช้',user_admin_changed:'เปลี่ยนสิทธิ์ผู้ดูแล',registration_code_created:'สร้างรหัสเชิญ',registration_code_imported:'เพิ่มรหัสเชิญเดิม',registration_code_revoked:'ยกเลิกรหัสเชิญ',login_rate_limited:'จำกัดการเข้าสู่ระบบ' } }; return labels[language]?.[event] || event; }
async function copyText(value, button) { try { await navigator.clipboard.writeText(value); } catch { const area = document.createElement('textarea'); area.value = value; area.style.position = 'fixed'; area.style.opacity = '0'; document.body.append(area); area.select(); document.execCommand('copy'); area.remove(); } if (button) { const before = button.textContent; button.textContent = t('copied'); setTimeout(() => { if (button.isConnected) button.textContent = before; }, 1400); } }
function inviteText(code) { const vars = { url: 'https://cm.caishen.today', code }; return `${t('inviteZh', vars)}\n\n${t('inviteEn', vars)}`; }
async function openAdmin() { $('#userMenu').hidden = true; $('#adminDialog').showModal(); $('#adminBody').innerHTML = '<p class="loading">…</p>'; try { const overview = await api('/api/admin/overview?panel=1'); renderAdmin(overview); } catch (error) { $('#adminBody').innerHTML = `<p class="error">${esc(error.message)}</p>`; } }
function renderAdmin(overview) { const prefixes = overview.namePrefixes || { prefixes: [] }, statusName = { active: t('allow'), restricted: t('restrict'), disabled: t('disabled') }, emptyCodes = language === 'zh' ? '还没有授权码' : language === 'th' ? 'ยังไม่มีรหัสเชิญ' : 'No access codes yet'; $('#adminBody').innerHTML = `<p class="detail-tag">ADMIN CONSOLE</p><h2 class="detail-title">${esc(t('adminTitle'))}</h2><div id="adminNotice" class="admin-notice" hidden></div><details class="admin-section" id="placeReviewPanel"><summary>地点资料待核对</summary><div id="placeReviewRows" aria-live="polite"></div></details>${overview.canManageUsers !== false ? `<section class="admin-section"><div class="section-heading"><div><h3>${esc(t('users'))}</h3><p>${overview.users.length} ${esc(t('accounts'))}</p></div></div><div class="user-table">${overview.users.map(user => `<div class="user-row"><div class="user-identity"><strong>${esc(user.name)}</strong><small>${esc(user.id)}${user.coFounder ? ` · ${esc(t('coFounder'))}` : user.admin ? ` · ${esc(t('administrator'))}` : ''}</small><small>${esc(t('lastLogin'))} ${user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString(language === 'zh' ? 'zh-CN' : language) : esc(t('never'))}</small></div><div class="user-controls"><label><span>${esc(t('role'))}</span><select data-user-admin="${esc(user.id)}" ${user.id === currentUser.id ? 'disabled' : ''}><option value="member" ${!user.admin && !user.coFounder ? 'selected' : ''}>${esc(t('member'))}</option><option value="coFounder" ${user.coFounder ? 'selected' : ''}>${esc(t('coFounder'))}</option><option value="admin" ${user.admin ? 'selected' : ''}>${esc(t('administrator'))}</option></select></label><label><span>${esc(t('allow'))}</span><select data-user-status="${esc(user.id)}" ${user.id === currentUser.id ? 'disabled' : ''}>${Object.entries(statusName).map(([value, label]) => `<option value="${value}" ${user.status === value ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select></label></div></div>`).join('')}</div></section>` : ''}<section class="admin-section"><div class="section-heading"><div><h3>${esc(t('codes'))}</h3><p>${esc(t(overview.canRevokeCodes === false ? 'codeCoFounderHint' : 'codeAdminHint'))}</p></div></div><form id="codeForm" class="inline-form"><input id="codeLabel" maxlength="40" placeholder="${esc(t('labelPlaceholder'))}"><select id="codeStyle"><option value="zh">${esc(t('zhCode'))}</option><option value="en">${esc(t('enCode'))}</option></select><input id="codeUses" type="number" min="1" max="100" value="1" aria-label="${esc(t('uses'))}"><button class="primary" type="submit">${esc(t('generate'))}</button></form><div class="code-list">${overview.codes.slice().reverse().map(code => { const remaining = Math.max(0, code.maxUses - code.used); return `<article class="code-row"><div class="code-info"><strong>${esc(code.label)}</strong><code>${esc(code.code || t('legacyCode'))}</code><span>${esc(t('used'))} ${code.used} · ${esc(t('remaining'))} ${remaining} · ${esc(code.active ? t('available') : t('stopped'))}</span></div><div class="code-actions">${code.code ? `<button type="button" data-copy-code="${esc(code.code)}">${esc(t('copyInvite'))}</button>` : ''}${overview.canRevokeCodes !== false && code.active && remaining ? `<button class="danger-button" type="button" data-revoke-code="${esc(code.id)}">${esc(t('revoke'))}</button>` : ''}</div></article>`; }).join('') || `<p class="muted">${esc(emptyCodes)}</p>`}</div></section>${renderNamingSection(prefixes)}${renderBotSection(overview.botClients || [])}${overview.canManageUsers !== false ? `<details id="activityPanel" class="admin-section activity-panel"><summary>${esc(t('activity'))}</summary><div id="activityBody" class="audit-list" aria-live="polite"></div></details>` : ''}`;
  $('#codeForm').insertAdjacentHTML('afterend', `<div class="manual-code-box"><div><strong>${esc(t('manualCodeTitle'))}</strong><p>${esc(t('manualCodeHint'))}</p></div><form id="manualCodeForm" class="inline-form manual-code-form"><input id="manualCode" required minlength="4" maxlength="32" autocomplete="off" placeholder="${esc(t('manualCodePlaceholder'))}"><input id="manualCodeLabel" maxlength="40" placeholder="${esc(t('labelPlaceholder'))}"><input id="manualCodeUses" type="number" min="1" max="100" value="1" aria-label="${esc(t('uses'))}"><button type="submit">${esc(t('importCode'))}</button></form></div>`);
  const notice = message => { const node = $('#adminNotice'); node.hidden = false; node.textContent = message; setTimeout(() => { if (node.isConnected) node.hidden = true; }, 2400); };
  document.querySelectorAll('[data-user-status]').forEach(select => select.onchange = async () => { try { await api(`/api/admin/users/${encodeURIComponent(select.dataset.userStatus)}/status`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: select.value }) }); notice(t('statusUpdated')); } catch (error) { notice(error.message); await openAdmin(); } });
  document.querySelectorAll('[data-user-admin]').forEach(select => select.onchange = async () => { try { await api(`/api/admin/users/${encodeURIComponent(select.dataset.userAdmin)}/admin`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ role: select.value }) }); await openAdmin(); } catch (error) { notice(error.message); await openAdmin(); } });
  $('#codeForm').onsubmit = async event => { event.preventDefault(); try { await api('/api/admin/codes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ label: $('#codeLabel').value, style: $('#codeStyle').value, maxUses: Number($('#codeUses').value) }) }); await openAdmin(); } catch (error) { notice(error.message); } };
  $('#manualCodeForm').onsubmit = async event => { event.preventDefault(); try { await api('/api/admin/codes/manual', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: $('#manualCode').value.trim(), label: $('#manualCodeLabel').value, maxUses: Number($('#manualCodeUses').value) }) }); await openAdmin(); } catch (error) { notice(error.message); } };
  document.querySelectorAll('[data-copy-code]').forEach(button => button.onclick = () => copyText(inviteText(button.dataset.copyCode), button));
  document.querySelectorAll('[data-revoke-code]').forEach(button => button.onclick = async () => { if (!confirm(t('confirmRevoke'))) return; try { await api(`/api/admin/codes/${encodeURIComponent(button.dataset.revokeCode)}`, { method: 'DELETE' }); await openAdmin(); } catch (error) { notice(error.message); } });
  bindBotPanel(notice);
  bindNamingForm(notice);
  bindPlaceReview();
  const activity = $('#activityPanel');
  if (activity) activity.ontoggle = async () => {
    if (!activity.open || activity.dataset.loaded) return;
    const body = activity.querySelector('#activityBody');
    activity.dataset.loaded = 'pending';
    body.textContent = '…';
    try {
      const { audit } = await api('/api/admin/activity');
      body.innerHTML = audit.map(row => `<div><span>${esc(eventLabel(row.event))}</span><strong>${esc(row.user || row.target || '—')}</strong><time>${esc(new Date(row.at).toLocaleString())}</time></div>`).join('') || '<p class="muted">暂无记录</p>';
      activity.dataset.loaded = 'true';
    } catch (error) {
      delete activity.dataset.loaded;
      body.textContent = error.message;
    }
  };
  $('#repairContributions').onclick = async () => { try { const result = await api('/api/admin/contributions/repair', { method: 'POST' }); await openAdmin(); notice(t('repairDone', result)); } catch (error) { notice(error.message); } };
}

function bindPlaceReview() {
  const panel = $('#placeReviewPanel'), body = $('#placeReviewRows');
  if (!panel || !body) return;
  let pending = [], total = 0, limit = 20, loaded = false, view = 'identity';
  const render = () => {
    const identity = pending.filter(row => row.needsIdentityReview);
    const records = view === 'identity' ? identity : pending.filter(row => !row.needsIdentityReview);
    body.innerHTML = `<div class="place-review-actions">
      <button type="button" data-review-view="identity" aria-pressed="${view === 'identity'}">店名与地图（${identity.length}）</button>
      <button type="button" data-review-view="details" aria-pressed="${view === 'details'}">资料和照片（${pending.length - identity.length}）</button></div>
      <p class="muted">${pending.length} / ${total} 条仍有待核对项目。</p>
      ${records.length ? '' : '<p class="muted">当前没有待处理记录。</p>'}
      ${records.slice(0, limit).map(row => `<article class="place-review-row">
        <strong>${esc(row.name)}</strong>
        <p>${row.reasons.map(esc).join(' · ')}</p>
        ${row.candidates.map(candidate => `<div class="place-review-actions">
          <a href="${esc(candidate.url)}" target="_blank" rel="noreferrer">${esc(candidate.label)} ↗</a>
          <button type="button" data-review-candidate="${esc(candidate.url)}" data-review-id="${esc(row.id)}">带入编辑</button>
        </div>`).join('')}
        <div class="place-review-actions">
          <button type="button" data-review-id="${esc(row.id)}">维护地点</button>
          ${row.needsIdentityReview && row.primary && !row.confirmed ? `<button type="button" data-confirm-review="${esc(row.id)}">确认当前店名与地图</button>` : ''}
        </div>
      </article>`).join('')}
      ${records.length > limit ? '<button type="button" data-review-more>显示更多</button>' : ''}`;
  };
  const load = async () => {
    body.textContent = '正在读取复核清单…';
    try {
      ({ total, pending } = await api('/api/admin/place-review'));
      loaded = true;
      render();
    } catch (error) { body.textContent = error.message; }
  };
  panel.ontoggle = () => { if (panel.open && !loaded) load(); };
  body.onclick = async event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.reviewView) { view = button.dataset.reviewView; limit = 20; render(); return; }
    if (button.hasAttribute('data-review-more')) { limit += 20; render(); return; }
    if (button.dataset.reviewId) {
      $('#adminDialog').close();
      openPlaceEditor(button.dataset.reviewId);
      if (button.dataset.reviewCandidate && $('#editMaps')) $('#editMaps').value = button.dataset.reviewCandidate;
      return;
    }
    const row = pending.find(entry => entry.id === button.dataset.confirmReview);
    if (!row || !confirm(`你已在 Google Maps 核对「${row.storeName}」的店名及地址？`)) return;
    button.disabled = true;
    try {
      await api('/api/admin/place-review/' + encodeURIComponent(row.id) + '/confirm', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fingerprint: row.fingerprint })
      });
      await load();
    } catch (error) { button.disabled = false; alert(error.message); }
  };
}

function renderNamingSection(prefixes) {
  return `<section class="admin-section">
    <div class="section-heading"><div><h3>${esc(t('namePrefixTitle'))}</h3><p>${esc(t('namePrefixHint'))}</p></div></div>
    <form id="prefixForm" class="admin-field-grid">
      <label class="admin-wide"><span>${esc(t('namePrefixTitle'))}</span><input id="prefixInput" maxlength="30" value="${esc(prefixes.prefixes.join('，'))}"></label>
      <label><span>${esc(t('nameOne'))}</span><input id="nameOneInput" maxlength="24" value="${esc(prefixes.nameOne)}"></label>
      <label><span>${esc(t('nameTwo'))}</span><input id="nameTwoInput" maxlength="24" value="${esc(prefixes.nameTwo)}"></label>
      <output id="namingPreview" class="admin-wide muted" aria-live="polite"></output>
      <button type="submit" class="primary">${esc(t('namePrefixSave'))}</button>
    </form>
    <p class="muted">${esc(t('repairHint'))}</p><button type="button" id="repairContributions">${esc(t('repairRun'))}</button>
  </section>`;
}

function bindNamingForm(notice) {
  const form = $('#prefixForm');
  const values = () => ({ prefixes: $('#prefixInput').value.split(/[,，]/).map(value => value.trim()).filter(Boolean), nameOne: $('#nameOneInput').value.trim(), nameTwo: $('#nameTwoInput').value.trim() });
  const preview = () => {
    const { prefixes, nameOne, nameTwo } = values();
    const custom = [nameOne, nameTwo].filter(Boolean).join('‖');
    $('#namingPreview').textContent = custom ? `${custom}@店名` : `${prefixes.slice(0, 3).join(' ') || '推荐标签'} // 店名 // 类别`;
  };
  form.oninput = preview;
  preview();
  form.onsubmit = async event => {
    event.preventDefault();
    try {
      await api('/api/admin/name-prefixes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(values()) });
      await openAdmin();
    } catch (error) { notice(error.message); }
  };
}

function renderBotSection(clients) {
  return `<section class="admin-section"><div class="section-heading"><div><h3>Bot 接入</h3></div></div>
    <form id="newBotClient" class="admin-bot-actions">
      <label><span>主机备注</span><input name="label" required maxlength="80" placeholder="例如：NAS / 曼谷 Hermes"></label>
      <button class="primary" type="submit">新建</button>
    </form>
    <div class="admin-bot-clients">${clients.map(client => `<form class="admin-bot-client" data-bot-client="${esc(client.id)}">
      <label><span>主机备注 · ${client.active ? '已启用' : '已停用'}</span><input name="label" required maxlength="80" value="${esc(client.label)}"></label>
      <div class="admin-bot-actions"><button type="submit">保存备注</button>
      ${client.active ? '<button type="button" data-bot-copy>复制完整接入</button><button type="button" class="danger-button" data-bot-disable>停用</button>' : ''}</div>
    </form>`).join('')}</div>
    <div id="botBundlePanel" hidden><label for="botBundleText">完整接入资料（含私密令牌）</label><textarea id="botBundleText" readonly rows="7"></textarea><button id="copyBotBundle" type="button">复制全部</button></div>
  </section>`;
}

function bindBotPanel(notice) {
  const jsonRequest = (method, label) => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ label }) });
  function showBundle(bundle) {
    $('#botBundleText').value = bundle;
    $('#botBundlePanel').hidden = false;
    $('#botBundlePanel').scrollIntoView({ block: 'nearest' });
    $('#copyBotBundle').onclick = async () => {
      try { await navigator.clipboard.writeText(bundle); notice(t('copied')); }
      catch { const area = $('#botBundleText'); area.focus(); area.select(); }
    };
  }
  const create = $('#newBotClient');
  create.onsubmit = async event => {
    event.preventDefault();
    const button = create.querySelector('button');
    button.disabled = true;
    try {
      const { bundle } = await api('/api/admin/bot/clients', jsonRequest('POST', create.elements.label.value));
      await openAdmin();
      showBundle(bundle);
    } catch (error) { notice(error.message); }
    finally { button.disabled = false; }
  };
  document.querySelectorAll('[data-bot-client]').forEach(form => {
    const path = '/api/admin/bot/clients/' + encodeURIComponent(form.dataset.botClient);
    form.onsubmit = async event => {
      event.preventDefault();
      try { await api(path, jsonRequest('PATCH', form.elements.label.value)); await openAdmin(); }
      catch (error) { notice(error.message); }
    };
    const copy = form.querySelector('[data-bot-copy]');
    if (copy) copy.onclick = async () => {
      try { const { bundle } = await api(path + '/bundle'); showBundle(bundle); await $('#copyBotBundle').onclick(); }
      catch (error) { notice(error.message); }
    };
    const disable = form.querySelector('[data-bot-disable]');
    if (disable) disable.onclick = async () => {
      if (!confirm('停用这个主机的 Bot 接入？')) return;
      try { await api(path, { method: 'DELETE' }); await openAdmin(); }
      catch (error) { notice(error.message); }
    };
  });
}
$('#adminButton').onclick = openAdmin; $('#closeAdmin').onclick = () => $('#adminDialog').close(); $('#adminDialog').onclick = event => { if (event.target === $('#adminDialog')) $('#adminDialog').close(); };

document.addEventListener('error', event => { const image = event.target; if (!(image instanceof HTMLImageElement) || !image.matches('[data-place-image]') || image.dataset.failed) return; const alternatives = JSON.parse(image.dataset.alternatives || '[]'); if (alternatives.length) { image.dataset.alternatives = JSON.stringify(alternatives.slice(1)); image.src = alternatives[0]; return; } image.dataset.failed = 'true'; const figure = image.closest('figure'); if (figure) { figure.classList.add('image-failed'); image.remove(); if (!figure.querySelector('.image-fallback')) figure.insertAdjacentHTML('afterbegin', `<div class="image-fallback" role="img" aria-label="${esc(t('imageUnavailable'))}"><span>□</span><small>${esc(t('imageUnavailable'))}</small></div>`); } else image.remove(); }, true);

Object.assign(messages.zh, { coFounder: '联合创始人', codeCoFounderHint: '可创建、查看和复制邀请码' });
Object.assign(messages.en, { coFounder: 'Co-founder', codeCoFounderHint: 'Create, view, and copy invitation codes' });
Object.assign(messages.ja, { coFounder: '共同創設者', codeCoFounderHint: '招待コードの作成・表示・コピー' });
Object.assign(messages.th, { coFounder: 'ผู้ร่วมก่อตั้ง', codeCoFounderHint: 'สร้าง ดู และคัดลอกรหัสเชิญ' });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js?v=52');
applyTheme(theme);
applyLanguage();
boot();
