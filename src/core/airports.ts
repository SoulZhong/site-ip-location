/**
 * CDN 机房常用的机场/都市代码 → [城市, 国家代码]。
 * 只收录常见的；查不到时界面上只显示代码。
 */
const AIRPORTS: Record<string, [string, string]> = {
  // 东亚
  HKG: ['香港', 'HK'], TPE: ['台北', 'TW'], KHH: ['高雄', 'TW'], MFM: ['澳门', 'MO'],
  NRT: ['东京', 'JP'], HND: ['东京', 'JP'], TYO: ['东京', 'JP'], KIX: ['大阪', 'JP'], ITM: ['大阪', 'JP'],
  OSA: ['大阪', 'JP'], FUK: ['福冈', 'JP'], OKA: ['冲绳', 'JP'],
  ICN: ['首尔', 'KR'], GMP: ['首尔', 'KR'], SEL: ['首尔', 'KR'], PUS: ['釜山', 'KR'],
  PEK: ['北京', 'CN'], PKX: ['北京', 'CN'], SHA: ['上海', 'CN'], PVG: ['上海', 'CN'], CAN: ['广州', 'CN'],
  SZX: ['深圳', 'CN'], CTU: ['成都', 'CN'], HGH: ['杭州', 'CN'], ULN: ['乌兰巴托', 'MN'],
  // 东南亚、南亚
  SIN: ['新加坡', 'SG'], QPG: ['新加坡', 'SG'], KUL: ['吉隆坡', 'MY'], BKK: ['曼谷', 'TH'],
  CGK: ['雅加达', 'ID'], JKT: ['雅加达', 'ID'], MNL: ['马尼拉', 'PH'], SGN: ['胡志明市', 'VN'],
  HAN: ['河内', 'VN'], PNH: ['金边', 'KH'], RGN: ['仰光', 'MM'],
  BOM: ['孟买', 'IN'], DEL: ['新德里', 'IN'], MAA: ['金奈', 'IN'], BLR: ['班加罗尔', 'IN'],
  HYD: ['海得拉巴', 'IN'], CCU: ['加尔各答', 'IN'], CMB: ['科伦坡', 'LK'], KHI: ['卡拉奇', 'PK'],
  DAC: ['达卡', 'BD'], KTM: ['加德满都', 'NP'],
  // 大洋洲
  SYD: ['悉尼', 'AU'], MEL: ['墨尔本', 'AU'], BNE: ['布里斯班', 'AU'], PER: ['珀斯', 'AU'],
  ADL: ['阿德莱德', 'AU'], AKL: ['奥克兰', 'NZ'],
  // 北美
  LAX: ['洛杉矶', 'US'], SJC: ['圣何塞', 'US'], SFO: ['旧金山', 'US'], SEA: ['西雅图', 'US'],
  PDX: ['波特兰', 'US'], LAS: ['拉斯维加斯', 'US'], PHX: ['凤凰城', 'US'], DEN: ['丹佛', 'US'],
  DFW: ['达拉斯', 'US'], IAH: ['休斯敦', 'US'], ORD: ['芝加哥', 'US'], CHI: ['芝加哥', 'US'],
  MSP: ['明尼阿波利斯', 'US'], DTW: ['底特律', 'US'], ATL: ['亚特兰大', 'US'], MIA: ['迈阿密', 'US'],
  IAD: ['华盛顿', 'US'], WDC: ['华盛顿', 'US'], BWI: ['巴尔的摩', 'US'], JFK: ['纽约', 'US'],
  EWR: ['纽瓦克', 'US'], NYC: ['纽约', 'US'], LGA: ['纽约', 'US'], BOS: ['波士顿', 'US'],
  PHL: ['费城', 'US'], CLT: ['夏洛特', 'US'], SLC: ['盐湖城', 'US'], MCI: ['堪萨斯城', 'US'],
  STL: ['圣路易斯', 'US'], HNL: ['檀香山', 'US'], ANC: ['安克雷奇', 'US'],
  YYZ: ['多伦多', 'CA'], YUL: ['蒙特利尔', 'CA'], YVR: ['温哥华', 'CA'], YYC: ['卡尔加里', 'CA'],
  MEX: ['墨西哥城', 'MX'], QRO: ['克雷塔罗', 'MX'],
  // 南美
  GRU: ['圣保罗', 'BR'], GIG: ['里约热内卢', 'BR'], EZE: ['布宜诺斯艾利斯', 'AR'], SCL: ['圣地亚哥', 'CL'],
  BOG: ['波哥大', 'CO'], LIM: ['利马', 'PE'],
  // 欧洲
  LHR: ['伦敦', 'GB'], LON: ['伦敦', 'GB'], LCY: ['伦敦', 'GB'], MAN: ['曼彻斯特', 'GB'], EDI: ['爱丁堡', 'GB'],
  DUB: ['都柏林', 'IE'], AMS: ['阿姆斯特丹', 'NL'], FRA: ['法兰克福', 'DE'], MUC: ['慕尼黑', 'DE'],
  BER: ['柏林', 'DE'], TXL: ['柏林', 'DE'], HAM: ['汉堡', 'DE'], DUS: ['杜塞尔多夫', 'DE'],
  CDG: ['巴黎', 'FR'], PAR: ['巴黎', 'FR'], MRS: ['马赛', 'FR'], BRU: ['布鲁塞尔', 'BE'],
  ZRH: ['苏黎世', 'CH'], GVA: ['日内瓦', 'CH'], VIE: ['维也纳', 'AT'], MXP: ['米兰', 'IT'],
  MIL: ['米兰', 'IT'], FCO: ['罗马', 'IT'], MAD: ['马德里', 'ES'], BCN: ['巴塞罗那', 'ES'],
  LIS: ['里斯本', 'PT'], CPH: ['哥本哈根', 'DK'], ARN: ['斯德哥尔摩', 'SE'], STO: ['斯德哥尔摩', 'SE'],
  OSL: ['奥斯陆', 'NO'], HEL: ['赫尔辛基', 'FI'], WAW: ['华沙', 'PL'], PRG: ['布拉格', 'CZ'],
  BUD: ['布达佩斯', 'HU'], OTP: ['布加勒斯特', 'RO'], SOF: ['索非亚', 'BG'], ATH: ['雅典', 'GR'],
  IST: ['伊斯坦布尔', 'TR'], KBP: ['基辅', 'UA'], DME: ['莫斯科', 'RU'], SVO: ['莫斯科', 'RU'],
  LED: ['圣彼得堡', 'RU'], RIX: ['里加', 'LV'], TLL: ['塔林', 'EE'], VNO: ['维尔纽斯', 'LT'],
  // 中东、非洲
  DXB: ['迪拜', 'AE'], FJR: ['富查伊拉', 'AE'], AUH: ['阿布扎比', 'AE'], DOH: ['多哈', 'QA'],
  BAH: ['巴林', 'BH'], RUH: ['利雅得', 'SA'], JED: ['吉达', 'SA'], TLV: ['特拉维夫', 'IL'],
  AMM: ['安曼', 'JO'], KWI: ['科威特', 'KW'], MCT: ['马斯喀特', 'OM'],
  JNB: ['约翰内斯堡', 'ZA'], CPT: ['开普敦', 'ZA'], LOS: ['拉各斯', 'NG'], NBO: ['内罗毕', 'KE'],
  CAI: ['开罗', 'EG'], CMN: ['卡萨布兰卡', 'MA'],
};

export function lookupAirport(code: string): { city: string; countryCode: string } | undefined {
  const hit = AIRPORTS[code.toUpperCase()];
  return hit ? { city: hit[0], countryCode: hit[1] } : undefined;
}
