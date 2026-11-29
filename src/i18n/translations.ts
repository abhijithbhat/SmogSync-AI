export type AppLanguage = 'en' | 'hi';

export interface TranslationBundle {
  brandName: string;
  tagline: string;
  skipToContent: string;
  nav: {
    dashboard: string;
    household: string;
    routine: string;
    community: string;
    indoor: string;
    impact: string;
    assistant: string;
    about: string;
  };
  actions: {
    tryDemo: string;
    fetchLive: string;
    savePlan: string;
    exportJson: string;
    exportCsv: string;
    importWorkspace: string;
    resetData: string;
    installApp: string;
    confirm: string;
    reject: string;
    accept: string;
    decline: string;
  };
  states: {
    live: string;
    cached: string;
    demo: string;
    unavailable: string;
    offlineBanner: string;
  };
  headings: {
    dashboardTitle: string;
    householdTitle: string;
    routineTitle: string;
    communityTitle: string;
    indoorTitle: string;
    impactTitle: string;
    assistantTitle: string;
    aboutTitle: string;
  };
}

export const TRANSLATIONS: Record<AppLanguage, TranslationBundle> = {
  en: {
    brandName: 'SmogSync AI',
    tagline: 'Cleaner routines. Fairer communities. Measurable impact.',
    skipToContent: 'Skip to main content',
    nav: {
      dashboard: 'Dashboard',
      household: 'My Household',
      routine: 'Smart Routine',
      community: 'CommunitySync',
      indoor: 'IndoorShield',
      impact: 'ImpactLedger',
      assistant: 'SyncMind AI',
      about: 'Methodology',
    },
    actions: {
      tryDemo: 'Try Demo Scenario',
      fetchLive: 'Refresh Live AirPulse',
      savePlan: 'Save Plan Snapshot',
      exportJson: 'Export JSON',
      exportCsv: 'Export CSV Report',
      importWorkspace: 'Import JSON',
      resetData: 'Reset Local Data',
      installApp: 'Install App',
      confirm: 'Confirm Locally',
      reject: 'Reject',
      accept: 'Accept Shift',
      decline: 'Decline',
    },
    states: {
      live: 'Live Modelled Forecast',
      cached: 'Cached Forecast (Not Live)',
      demo: 'Synthetic Demo Fixture',
      unavailable: 'Forecast Unavailable',
      offlineBanner: 'Offline mode active — saved plans remain usable; cached air data is timestamped and not live.',
    },
    headings: {
      dashboardTitle: 'AirPulse & Clean-Air Overview',
      householdTitle: 'FamilyTwin Household Model',
      routineTitle: 'RoutineShift Constraint Optimiser',
      communityTitle: 'CommunitySync & FairAir Coordination',
      indoorTitle: 'IndoorShield Evidence Guide',
      impactTitle: 'ImpactLedger Counterfactual Analysis',
      assistantTitle: 'SyncMind Grounded Assistant',
      aboutTitle: 'Methodology, Privacy & Responsible AI',
    },
  },
  hi: {
    brandName: 'SmogSync AI',
    tagline: 'स्वच्छ दिनचर्या। न्यायसंगत समुदाय। मापने योग्य प्रभाव।',
    skipToContent: 'मुख्य सामग्री पर जाएं',
    nav: {
      dashboard: 'डैशबोर्ड',
      household: 'मेरा परिवार',
      routine: 'स्मार्ट दिनचर्या',
      community: 'कम्युनिटी सिंक',
      indoor: 'इनडोर शील्ड',
      impact: 'प्रभाव लेजर',
      assistant: 'सिंकमाइंड AI',
      about: 'पद्धति और नीति',
    },
    actions: {
      tryDemo: 'डेमो परिदृश्य आज़माएं',
      fetchLive: 'लाइव एयरपल्स रीफ़्रेश करें',
      savePlan: 'योजना सहेजें',
      exportJson: 'JSON निर्यात',
      exportCsv: 'CSV रिपोर्ट निर्यात',
      importWorkspace: 'JSON आयात करें',
      resetData: 'स्थानीय डेटा रीसेट करें',
      installApp: 'ऐप इंस्टॉल करें',
      confirm: 'स्थानीय पुष्टि करें',
      reject: 'अस्वीकार करें',
      accept: 'बदलाव स्वीकारें',
      decline: 'मना करें',
    },
    states: {
      live: 'लाइव मॉडल पूर्वानुमान',
      cached: 'कैश्ड पूर्वानुमान (लाइव नहीं)',
      demo: 'सिंथेटिक डेमो डेटा',
      unavailable: 'पूर्वानुमान अनुपलब्ध',
      offlineBanner: 'ऑफ़लाइन मोड सक्रिय — सहेजी गई योजनाएं उपलब्ध हैं; कैश्ड वायु डेटा लाइव नहीं है।',
    },
    headings: {
      dashboardTitle: 'एयरपल्स और स्वच्छ-वायु सारांश',
      householdTitle: 'फ़ैमिलीट्विन घरेलू प्रोफ़ाइल',
      routineTitle: 'रूटीनशिफ्ट दिनचर्या अनुकूलक',
      communityTitle: 'कम्युनिटी सिंक और फेयरएयर समन्वय',
      indoorTitle: 'इनडोर शील्ड प्रमाण-आधारित मार्गदर्शन',
      impactTitle: 'इम्पैक्ट लेजर तुलनात्मक विश्लेषण',
      assistantTitle: 'सिंकमाइंड सहायक',
      aboutTitle: 'कार्यप्रणाली, गोपनीयता और जिम्मेदार AI',
    },
  },
};
