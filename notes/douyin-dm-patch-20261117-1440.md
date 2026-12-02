# 鎶栭煶妯″潡鏀瑰姩鏃ュ織锛堢淇℃敼涓哄彲鍥炲埆浜猴級

鏃堕棿锛?026-11-17 14:40
瑕佹眰浜猴細101锛堢帇姊撳ゥ锛?鐩殑锛氭姈闊崇淇″姛鑳藉師鏈啓姝汇€屽彧鍥炰富浜?uid銆嶏紝鏀规垚涔熻兘鍥炲埆浜虹殑绉佷俊銆?
## 涓€銆佸浠斤紙鍥炴粴鐢ㄨ繖涓級

D:\Aurabot\qq-chats\backup\douyin-20261117-144038\
  duty.mjs   54816 瀛楄妭锛堟敼鍓嶅師鏍凤級
  site.mjs   37685 瀛楄妭锛堟敼鍓嶅師鏍凤級
  cache\duty.mjs, cache\site.mjs锛堝綋鏃惰繍琛屽壇鏈級

## 浜屻€佹敼浜嗗摢涓や釜鏂囦欢

婧愮洰褰曪細锛堟湰鏈猴級\.dsh\plugins-data\aurabot\modules\douyin\lib\

1) site.mjs
   - 鏂板 async function conversations()锛堢害 517 琛岃捣锛?     鎵撳紑 https://www.douyin.com/chat?isPopup=1锛屾壂宸︿晶浼氳瘽琛岋紙height 40~120銆亁<450锛夛紝
     浠?react fiber 鐨?memoizedProps 閲屽彇 conversationId锛堝舰濡?0:1:a:b锛夛紝
     鍘绘帀鑷繁 uid 鍚庡墿涓嬬殑灏辨槸瀵规柟 uid锛岃繑鍥?[{ uid, convId, text }]銆?     璇讳笉鍒板氨杩斿洖绌烘暟缁勶紝涓嶇寽銆佷笉鍙戞秷鎭€?   - return 瀵煎嚭鍒楄〃閲屽姞浜?conversations銆?
2) duty.mjs
   - 鏂板 async function checkOtherDms(from = '瀹氭椂', max = 3)锛堢害 866 琛岃捣锛?     娴佺▼锛歳eady() 鈫?site.conversations() 鈫?閫愪釜浼氳瘽 site.dms(uid) 璇绘秷鎭?鈫?     鍙寫銆屼笉鏄嚜宸卞彂鐨?+ 娌¤杩囩殑 + 30 鍒嗛挓鍐呯殑銆嶁啋 hub.runSystemTurn('douyin-dm-other') 鐢ㄥス鐨勫彛姘旂敓鎴愬洖澶?鈫?     site.sendDm 鍙戝嚭锛堟渶澶?2 鍙ワ紝鍙ラ棿 1.2~3 绉掗殢鏈猴級銆?     淇濇姢锛氭瘡鏉℃秷鎭渶澶氳瘯 3 娆★紱姣忔鏈€澶氬鐞?3 涓細璇濓紱涓讳汉閭ｆ潯浠嶈蛋鍘?checkOwnerDms 鐨勬彁绀鸿瘝銆?   - tick() 閲屽師鏉ユ槸 await checkOwnerDms('瀹氭椂')锛岀幇鍦ㄥ悗闈㈣拷鍔?await checkOtherDms('瀹氭椂')銆?   - return 瀵煎嚭鍒楄〃閲屽姞浜?checkOtherDms銆?
杩愯鍓湰锛堟ā鍧椾細鎶婃簮瑙ｅ寘鍒拌繖閲岋紝蹇呴』鍚屾锛屽凡鍚屾锛夛細
（本机）\.dsh\plugins-data\aurabot\modules\douyin\.aurabot-cache\1794897685307-011\lib\

## 涓夈€佹€庝箞鐢熸晥

妯″潡瑕侀噸鏂板姞杞斤紙閲嶅惎 DSH锛屾垨鍦ㄩ潰鏉块噷閲嶈浇杩欎釜妯″潡锛夈€?
## 鍥涖€佹€庝箞鍥炴粴

1. 鎶婂浠界洰褰曢噷鐨?site.mjs銆乨uty.mjs 瑕嗙洊鍥?   锛堟湰鏈猴級\.dsh\plugins-data\aurabot\modules\douyin\lib\
2. 鍒犳帀 （本机）\.dsh\plugins-data\aurabot\modules\douyin\.aurabot-cache 鏁翠釜鐩綍锛岃妯″潡閲嶆柊瑙ｅ寘
3. 閲嶅惎 DSH

## 浜斻€侀闄╀笌鏈獙璇佺偣

- 妯″潡鍗囩骇/閲嶈浼氳鐩栬繖娆℃敼鍔紙.aurabot-source.json 閲屾湁 sha256 璁板綍锛夈€?- conversations() 渚濊禆鎶栭煶鑱婂ぉ椤?DOM 閲?conversationId 鐨勭粨鏋勶紱鏀圭増鍚庡彲鑳借涓嶅埌 鈫?  姝ゆ椂杩斿洖绌烘暟缁勶紝鍙湅涓嶅洖鏉ワ紝涓嶄細璇彂缁欓敊鐨勪汉銆?- 缁欏埆浜哄洖绉佷俊鏈夐鎺ч闄╋紝鎵€浠ラ檺鍒讹細鍙洖 30 鍒嗛挓鍐呯殑鏂版秷鎭€佹瘡娆℃渶澶?3 涓細璇濄€佹瘡鏉℃渶澶?2 鍙ャ€?  鎻愮ず璇嶉噷绂佹鎵胯銆佹姤鍦板潃鐢佃瘽銆佸姖鍔犲井淇°€佹姤浠枫€?- 娌℃湁瀹炴祴锛?01 璇村厛涓嶇敤鎵撳紑杞欢璇曪級銆傜涓€娆¤窇璧锋潵瑕佺洴鏃ュ織閲岀殑
  銆屾墦寮€鍒汉鐨勭淇′細璇濆け璐ャ€嶃€屽洖鍒汉鐨勬姈闊崇淇″嚭閿欍€嶃€?