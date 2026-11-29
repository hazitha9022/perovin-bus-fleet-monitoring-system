export type SupportedLang = 'en' | 'si' | 'ta';

export interface TranslationDictionary {
  brandSubtitle: string;
  liveBadge: string;
  menu: {
    subtitle: string;
    live: string;
    liveTracking: string;
    fleet: string;
    reports: string;
    manage: string;
    map: string;
    satellite: string;
  };
  leftPanel: {
    title: string;
    subtitle: string;
    searchPlaceholder: string;
    all: string;
    moving: string;
    idle: string;
    offline: string;
    gpsOn: string;
    live: string;
    deselectHint: string;
  };
  rightCard: {
    speed: string;
    travelled: string;
    engine: string;
    engineOn: string;
    engineOff: string;
    on: string;
    off: string;
    fuel: string;
    engineTemp: string;
    gps: string;
    strong: string;
    playbackRoute: string;
    followBus: string;
    followingBus: string;
    deselect: string;
    deselectBus: string;
  };
  bottomBar: {
    totalBuses: string;
    moving: string;
    idle: string;
    offline: string;
    maintenance: string;
  };
  settings: {
    title: string;
    subtitle: string;
    languageTitle: string;
    languageSubtitle: string;
    languageLabel: string;
    languageDesc: string;
    themeLabel: string;
    shareLink: string;
    busesTab: string;
    driversTab: string;
    addBus: string;
    addDriver: string;
  };
}

export const TRANSLATIONS: Record<SupportedLang, TranslationDictionary> = {
  en: {
    brandSubtitle: 'Sri Lanka Fleet Monitoring',
    liveBadge: 'Live',
    menu: {
      subtitle: 'Sri Lanka Fleet Monitoring',
      live: 'Live',
      liveTracking: 'Live Tracking',
      fleet: 'Fleet',
      reports: 'Trip History',
      manage: 'Manage',
      map: 'Map',
      satellite: 'Satellite',
    },
    leftPanel: {
      title: 'Live Bus Tracking',
      subtitle: 'Real-time fleet visibility across Sri Lanka',
      searchPlaceholder: 'Search by bus plate, route, or depot...',
      all: 'All',
      moving: 'Moving',
      idle: 'Idle',
      offline: 'Offline',
      gpsOn: 'GPS On',
      live: 'Live',
      deselectHint: 'Click again to deselect',
    },
    rightCard: {
      speed: 'Speed',
      travelled: 'Travelled',
      engine: 'Engine',
      engineOn: 'ON',
      engineOff: 'OFF',
      on: 'ON',
      off: 'OFF',
      fuel: 'Fuel',
      engineTemp: 'Engine Temp',
      gps: 'GPS',
      strong: 'Strong',
      playbackRoute: 'Playback Route',
      followBus: 'Follow Bus',
      followingBus: 'Following Bus',
      deselect: 'Deselect bus',
      deselectBus: 'Deselect bus',
    },
    bottomBar: {
      totalBuses: 'Total Buses',
      moving: 'Moving',
      idle: 'Idle',
      offline: 'Offline',
      maintenance: 'Maintenance',
    },
    settings: {
      title: 'Settings & Fleet Management',
      subtitle:
        'Change application language (English, Sinhala, Tamil) and manage Lanka Ashok Leyland buses & drivers.',
      languageTitle: 'Application Language (Sri Lanka)',
      languageSubtitle:
        'Select your preferred language across the entire tracking system',
      languageLabel: 'Application Language (Sri Lanka)',
      languageDesc:
        'Switch the entire web application between English, Sinhala (සිංහල), and Tamil (தமிழ்).',
      themeLabel: 'Theme',
      shareLink: 'Share Link',
      busesTab: 'Buses',
      driversTab: 'Drivers',
      addBus: 'Add Bus',
      addDriver: 'Add Driver',
    },
  },
  si: {
    brandSubtitle: 'ශ්‍රී ලංකා බස් රථ නිරීක්ෂණ පද්ධතිය',
    liveBadge: 'සජීවී',
    menu: {
      subtitle: 'ශ්‍රී ලංකා බස් රථ නිරීක්ෂණ පද්ධතිය',
      live: 'සජීවී',
      liveTracking: 'සජීවී නිරීක්ෂණය',
      fleet: 'බස් රථ',
      reports: 'වාර්තා',
      manage: 'සැකසුම්',
      map: 'සිතියම',
      satellite: 'චන්ද්‍රිකා',
    },
    leftPanel: {
      title: 'සජීවී බස් රථ නිරීක්ෂණය',
      subtitle: 'ශ්‍රී ලංකාව පුරා සජීවී බස් රථ නිරීක්ෂණය',
      searchPlaceholder: 'බස් අංකය, මාර්ගය හෝ ඩිපෝව සොයන්න...',
      all: 'සියල්ල',
      moving: 'ධාවනය වේ',
      idle: 'නතර කර ඇත',
      offline: 'සංඥා නැත',
      gpsOn: 'GPS සක්‍රියයි',
      live: 'සජීවී',
      deselectHint: 'ඉවත් කිරීමට නැවත ක්ලික් කරන්න',
    },
    rightCard: {
      speed: 'වේගය',
      travelled: 'ගමන් කළ දුර',
      engine: 'එන්ජිම',
      engineOn: 'ක්‍රියාත්මකයි',
      engineOff: 'අක්‍රියයි',
      on: 'ON',
      off: 'OFF',
      fuel: 'ඉන්ධන',
      engineTemp: 'උෂ්ණත්වය',
      gps: 'GPS',
      strong: 'ප්‍රබලයි',
      playbackRoute: 'ගමන් මග නැවත බලන්න',
      followBus: 'බස් රථය ලුහුබඳින්න',
      followingBus: 'ලුහුබඳිමින් පවතී',
      deselect: 'තේරීම ඉවත් කරන්න',
      deselectBus: 'තේරීම ඉවත් කරන්න',
    },
    bottomBar: {
      totalBuses: 'මුළු බස් රථ',
      moving: 'ධාවනය වේ',
      idle: 'නතර කර ඇත',
      offline: 'සංඥා නැත',
      maintenance: 'නඩත්තු',
    },
    settings: {
      title: 'සැකසුම් සහ බස් රථ කළමනාකරණය',
      subtitle:
        'පද්ධතියේ භාෂාව වෙනස් කරන්න (ඉංග්‍රීසි, සිංහල, දෙමළ) සහ බස් රථ කළමනාකරණය කරන්න.',
      languageTitle: 'භාෂාව තෝරන්න (Language)',
      languageSubtitle: 'සම්පූර්ණ වෙබ් යෙදුම සඳහා ඔබ කැමති භාෂාව තෝරන්න',
      languageLabel: 'භාෂාව තෝරන්න (Language)',
      languageDesc:
        'සම්පූර්ණ වෙබ් යෙදුම ඉංග්‍රීසි, සිංහල හෝ දෙමළ භාෂාවට මාරු කරන්න.',
      themeLabel: 'තේමාව',
      shareLink: 'බෙදාගන්න',
      busesTab: 'බස් රථ',
      driversTab: 'රියදුරන්',
      addBus: 'බස් රථයක් එක් කරන්න',
      addDriver: 'රියදුරෙකු එක් කරන්න',
    },
  },
  ta: {
    brandSubtitle: 'இலங்கை பேருந்து கண்காணிப்பு அமைப்பு',
    liveBadge: 'நேரடி',
    menu: {
      subtitle: 'இலங்கை பேருந்து கண்காணிப்பு அமைப்பு',
      live: 'நேரடி',
      liveTracking: 'நேரடி கண்காணிப்பு',
      fleet: 'பேருந்துகள்',
      reports: 'அறிக்கைகள்',
      manage: 'அமைப்புகள்',
      map: 'வரைபடம்',
      satellite: 'செயற்கைக்கோள்',
    },
    leftPanel: {
      title: 'நேரடி பேருந்து கண்காணிப்பு',
      subtitle: 'இலங்கை முழுவதும் நிகழ்நேர பேருந்து கண்காணிப்பு',
      searchPlaceholder: 'பேருந்து எண், வழித்தடம் அல்லது டிப்போ தேடுக...',
      all: 'அனைத்தும்',
      moving: 'இயக்கத்தில்',
      idle: 'காத்திருப்பு',
      offline: 'ஆஃப்லைன்',
      gpsOn: 'GPS ஆன்',
      live: 'நேரடி',
      deselectHint: 'தேர்வை நீக்க மீண்டும் கிளிக் செய்க',
    },
    rightCard: {
      speed: 'வேகம்',
      travelled: 'பயணித்த தூரம்',
      engine: 'எஞ்சின்',
      engineOn: 'ஆன்',
      engineOff: 'ஆஃப்',
      on: 'ON',
      off: 'OFF',
      fuel: 'எரிபொருள்',
      engineTemp: 'வெப்பநிலை',
      gps: 'GPS',
      strong: 'வலுவானது',
      playbackRoute: 'பயண வழித்தடத்தை இயக்கு',
      followBus: 'பேருந்தை பின்தொடர்',
      followingBus: 'பின்தொடர்கிறது',
      deselect: 'தேர்வை நீக்கு',
      deselectBus: 'தேர்வை நீக்கு',
    },
    bottomBar: {
      totalBuses: 'மொத்த பேருந்துகள்',
      moving: 'இயக்கத்தில்',
      idle: 'காத்திருப்பு',
      offline: 'ஆஃப்லைன்',
      maintenance: 'பராமரிப்பு',
    },
    settings: {
      title: 'அமைப்புகள் மற்றும் பேருந்து நிர்வாகம்',
      subtitle:
        'பயன்பாட்டு மொழியை மாற்றவும் (ஆங்கிலம், சிங்களம், தமிழ்) மற்றும் பேருந்துகளை நிர்வகிக்கவும்.',
      languageTitle: 'பயன்பாட்டு மொழி (Language)',
      languageSubtitle: 'முழு இணைய பயன்பாட்டிற்கான மொழியைத் தேர்ந்தெடுக்கவும்',
      languageLabel: 'பயன்பாட்டு மொழி (Language)',
      languageDesc:
        'முழு இணைய பயன்பாட்டையும் ஆங்கிலம், சிங்களம் அல்லது தமிழுக்கு மாற்றவும்.',
      themeLabel: 'தீம்',
      shareLink: 'பகிர்',
      busesTab: 'பேருந்துகள்',
      driversTab: 'ஓட்டுநர்கள்',
      addBus: 'பேருந்தை சேர்',
      addDriver: 'ஓட்டுநரை சேர்',
    },
  },
};
