import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { doc, onSnapshot, setDoc } from "firebase/firestore";
import { auth, db } from "../firebase";

export type AppLanguage = "Kiswahili" | "English";

const translations: Record<string, string> = {
  "Mipangilio": "Settings",
  "Arifa (Notifications)": "Notifications",
  "Mahali (Location)": "Location",
  "Lugha": "Language",
  "Badilisha Password": "Change Password",
  "Toleo na Masasisho": "Version & Updates",
  "Toleo lililowekwa": "Installed version",
  "Toleo jipya": "Latest version",
  "Masasisho yaliyopakuliwa hutumika baada ya kufungua upya programu.": "Downloaded updates take effect after restarting the app.",
  "Msaada / Help": "Support / Help",
  "Futa Akaunti": "Delete Account",
  "Bonyeza kubadilisha": "Tap to change",
  "← Dashboard": "← Dashboard",
  "SIMU YANGU": "MY PHONE",
  "Karibu, ": "Welcome, ",
  "Toka": "Log out",
  "Mpango:": "Plan:",
  "BURE": "FREE",
  "Wasifu Wangu": "My Profile",
  "Taarifa za akaunti": "Account information",
  "Chagua mapendeleo": "Choose preferences",
  "Simu Zangu": "My Phones",
  "Simu ulizosajili": "Registered phones",
  "Arifa Zangu": "My Notifications",
  "Taarifa za akaunti yako": "Your account notifications",
  "Msaada wa SimuSalama": "SimuSalama Support",
  "Ramani": "Map",
  "Tazama ramani inayopatikana": "View available map",
  "Simu Zilizopotea": "Lost Phones",
  "Tafuta taarifa za simu": "Search phone information",
  "Ripoti Nimeikuta": "Report Found Phone",
  "Toa taarifa ya simu": "Submit a phone report",
  "Kagua IMEI": "Check IMEI",
  "Angalia taarifa za IMEI": "Check IMEI information",
  "Simu Zilizosajiliwa": "Registered Phones",
  "Ripoti Zilizopotea": "Lost Reports",
  "Zinafuatiliwa na Mfumo": "Monitored by System",
  "Arifa za karibuni": "Recent Notifications",
  "Simu Zangu Zilizosajiliwa": "My Registered Phones",
  "Ona Historia ya Location": "View Location History",
  "Hakuna location iliyohifadhiwa bado.": "No location has been saved yet.",
  "Hujasajili simu bado.": "You have not registered a phone yet.",
  "+ Sajili Simu": "+ Register Phone",
  "Ripoti Simu Iliyopotea": "Report Lost Phone",
  "Huna ripoti.": "You have no reports.",
  "Tazama arifa zote": "View all notifications",
  "Hakuna arifa bado.": "No notifications yet.",
  "Hali ya Tracking": "Tracking Status",
  "Hakuna simu iliyoidhinishwa kwa tracking bado.": "No phone has been approved for tracking yet.",
  "Tafuta Simu Yako": "Find Your Phone",
  "Taarifa zako binafsi pekee ndizo zinazoweza kuonyeshwa.": "Only your personal information can be displayed.",
  "Fuatilia Simu Yangu": "Track My Phone",
  "Simu Yako": "Your Phone",
  "Hali:": "Status:",
  "Ingia Kwenye Akaunti Yako": "Sign in to Your Account",
  "Jaza Email na Password kwanza": "Enter your email and password first",
  "Inaingia...": "Signing in...",
  "Ingia": "Sign in",
  "Huna akaunti? Jisajili hapa": "Don't have an account? Register here",
  "Email au Password si sahihi": "Email or password is incorrect",
  "Account yako imefungwa. Wasiliana na Admin.": "Your account is blocked. Contact support.",
  "Tengeneza Akaunti Mpya": "Create a New Account",
  "Jina Kamili": "Full Name",
  "Namba ya Simu 07XX...": "Phone Number 07XX...",
  "Jaza sehemu zote kwanza": "Please complete all fields first",
  "Inasajili...": "Registering...",
  "Jisajili": "Register",
  "Una akaunti?": "Already have an account?",
  "Thibitisha Email Yako": "Verify Your Email",
  "Code imetumwa kwa:": "A code was sent to:",
  "Fungua Gmail, angalia Inbox au Spam/Junk, kisha ingiza code hapa chini. Code inaisha baada ya dakika 5.": "Open Gmail, check Inbox or Spam/Junk, then enter the code below. The code expires after 5 minutes.",
  "Ingiza code ya tarakimu 6": "Enter the 6-digit code",
  "Inathibitisha...": "Verifying...",
  "Thibitisha Email": "Verify Email",
  "Tuma code tena": "Resend code",
  "Fungua Gmail": "Open Gmail",
  "Toleo la APK pekee": "APK version only",
  "Haipatikani kwenye kivinjari": "Not available in the browser",
  "Fungua APK ya SimuSalama kuona hali ya OTA.": "Open the SimuSalama APK to view OTA status.",
  "Haijulikani": "Unknown",
  "Update imepakuliwa; fungua upya app ili itumike.": "Update downloaded; restart the app to apply it.",
  "Uko kwenye toleo jipya kabisa.": "You are on the latest version.",
  "APK mpya inahitajika kabla ya OTA hii.": "A newer APK is required before this OTA can be installed.",
  "Update mpya inapatikana; mfumo wa OTA utaipakua kiotomatiki.": "A new update is available; the OTA system will download it automatically.",
  "Imeshindwa kusoma hali ya OTA. Hakikisha intaneti ipo.": "Could not read OTA status. Check your internet connection.",
  "Una uhakika unataka kufuta akaunti yako kabisa? Simu zako zote zitafutika. Hii haiwezi kutenduliwa.": "Are you sure you want to permanently delete your account? All your phones will be removed. This cannot be undone.",
  "Thibitisha tena: Futa akaunti yangu kabisa?": "Confirm again: Permanently delete my account?",
  "Tafadhali toka na uingie tena kwanza, kisha jaribu kufuta akaunti.": "Please sign out and sign in again, then try deleting your account.",
  "Zilizopotea": "Lost",
  "Zilizopatikana": "Found",
  "Jina lako": "Your name",
  "Hifadhi": "Save",
  "Ghairi": "Cancel",
  "Badilisha Wasifu": "Edit Profile",
  "Toka (Logout)": "Log out",
  "Arifa": "Notifications",
  "Taarifa": "Information",
  "Soma": "Read",
  "Futa": "Delete",
  "Hakuna arifa mpya": "No new notifications",
  "Simu": "Phone",
  "Sajili Simu": "Register Phone",
  "Taarifa za simu": "Phone information",
  "IMEI": "IMEI",
  "Tafuta Simu Yako": "Find Your Phone",
  "Fuatilia Simu Yangu": "Track My Phone",
  "Ingia Kwenye Akaunti Yako": "Sign in to your account",
  "Huna akaunti?": "Don't have an account?",
  "Tengeneza Akaunti Mpya": "Create a new account",
  "Thibitisha Email Yako": "Verify your email",
  "Code imetumwa kwa:": "Code sent to:",
  "Email": "Email",
  "Password": "Password",
  "Simu Yangu": "My Phone",
  "Mahali": "Location",
  "Hali": "Status",
  "Weka Ulinzi - Linda Email na Namba Yako": "Enable Protection - Protect Your Email and Number",
  "Ingia Command Center": "Open Command Center",
  "Mipangilio": "Settings",
  "Chagua mapendeleo": "Choose preferences",
  "Taarifa za akaunti yako": "Your account information",
  "Simu zilizosajiliwa": "Registered phones",
  "Hakuna simu iliyosajiliwa bado.": "No phone has been registered yet.",
  "Ombi limepokelewa.": "Request received.",
  "Live Tracking": "Live Tracking",
  "Mahali hapajatajwa": "Location not provided",
  "Ripoti Zangu za Simu Zilizopotea": "My Lost Phone Reports",
  "Tahadhari za Usalama": "Security Alerts",
  "Arifa Zangu - Zangu tu, sio za wote": "My Notifications - Only mine, not everyone else's",
  "Fungua Live Tracking": "Open Live Tracking",
  "Lipa ili kufungua Live Tracking": "Pay to unlock Live Tracking",
  "Nimemaliza Kulipa": "I have completed payment",
  "Omba Ufikiaji BURE - Mfumo Utahakiki": "Request FREE Access - Subject to System Review",
  "Funga": "Close",
  "Tuma": "Send",
  "Rudi": "Back",
  "Taarifa zako binafsi pekee ndizo zinazoweza kuonyeshwa.": "Only your personal information can be displayed.",
  "Location haijawekwa": "Location not set",
  "Hakuna GPS iliyotumwa na simu hii bado.": "No GPS data has been sent by this phone yet.",
  "Inasoma...": "Loading...",
  "Inasoma hali ya masasisho...": "Checking for updates...",
  "Imeshindwa kuhifadhi lugha. Jaribu tena.": "Could not save language. Please try again.",
  "Subiri Admin akubali tracking. GPS ya simu iliyopotea itaonekana baada ya idhini.": "Wait for tracking approval. The lost phone GPS will appear after approval.",
  "Angalia IMEI": "Check IMEI",
  "Kabla Hujainunua Simu, Iangalie Kwanza": "Before buying a phone, check it first",
  "Nimeikuta Simu Hii - Ripoti": "I Found This Phone - Report It",
  "Ili kupata IMEI, piga *#06# kwenye simu": "To find the IMEI, dial *#06# on the phone",
  "Ripoti Simu Iliopotea": "Report Lost Phone",
  "GPS hutumwa tu na app iliyo kwenye simu husika ikiwa online na ruhusa ya location ipo; hakuna tracking ya carrier.": "GPS is sent only by the app on the phone when it is online and location permission is enabled; carrier tracking is not available.",
  "✅ Asante Sana!": "✅ Thank You!",
  "Umeripoti umeikuta simu. Mwenyewe ametumiwa taarifa na atakupigia kupanga kukutana na zawadi.": "You reported that you found the phone. The owner has been notified and can contact you to arrange a meeting.",
  "Rudi Dashboard": "Return to Dashboard",
  "Umeikuta Simu?": "Did You Find a Phone?",
  "Msaidia Mwenyewe Aipate, Upate Zawadi": "Help the Owner Find It, and Receive a Reward",
  "Mwenye simu atakupigia kupanga kukutana na zawadi": "The phone owner will contact you to arrange a meeting and reward.",
  "Umeona mojawapo? Msaidia Aipate": "Seen one of these? Help return it",
  "Hakuna simu iliyoripotiwa kupotea": "No phones have been reported lost",
  "Habari njema! Hakuna mtu aliyepoteza simu sasa.": "Good news! No one has reported a lost phone right now.",
  "Nimeiona Simu Hii": "I Found This Phone",
  "Angalia Kama Simu Yako Ipo Hapa": "Check whether your phone is listed here",
  "Hakuna simu iliyopatikana bado": "No found phones have been reported yet",
  "Ukikuta simu, ripoti hapa ili mwenyewe aipate.": "If you find a phone, report it here so its owner can recover it.",
  "Nimekuta Simu - Ripoti": "I Found a Phone - Report",
  "Imepatikana": "Found",
  "Hii ni Simu Yangu": "This Is My Phone",
  "Ramani ya Simu": "Phone Map",
  "Zote": "All",
  "Zilizopotea": "Lost",
  "Zilizopatikana": "Found",
  "Mahali:": "Location:",
  "Zawadi:": "Reward:",
  "Simu imesajiliwa": "Phone registered",
  "IMEI imethibitishwa kwa muundo wa tarakimu 15 na Luhn. Hii si uthibitisho wa GSMA.": "The IMEI passed the 15-digit Luhn format check. This is not GSMA verification.",
  "Install SIMU YANGU App - BURE": "Install SIMU YANGU App - FREE",
  "Sajili Simu": "Register Phone",
  "Hakuna uthibitisho wa GSMA unaofanywa na mfumo huu.": "This system does not perform GSMA verification.",
  "✅ Ombi Limetumwa!": "✅ Request Sent!",
  "Msimamizi atahakiki na kuanzisha tracking ya simu yako.": "An administrator will review and activate tracking for your phone.",
  "Lipia Tracking": "Pay for Tracking",
  "HATUA 1: Tuma Pesa": "STEP 1: Send Payment",
  "Tuma": "Send",
  "Malipo yatafunguliwa baada ya msimamizi kuyathibitisha.": "Payment access will be enabled after administrator confirmation.",
  "HATUA 2: Thibitisha Malipo": "STEP 2: Confirm Payment",
  "Baada ya kutuma, Msimamizi / Iris AI atahakiki na kuanzisha tracking.": "After payment, the administrator / Iris AI will review and activate tracking.",
  "Simu yako iko salama nasi": "Your phone is safe with us",
  "Dashboard": "Dashboard",
  "Simu Zilizopotea Leo": "Phones Lost Today",
  "Ripoti Imepotea": "Report Lost",
  "Nimeikuta": "I Found One",
  "Fuatilia": "Track",
  "Simu Zilizopotea Karibu Nawe": "Lost Phones Near You",
  "Hakuna simu iliyoripotiwa kupotea leo karibu nawe.": "No phones have been reported lost near you today.",
  "Mfumo unahakiki ulinzi wako...": "The system is checking your protection...",
  "Weka Ulinzi - Active Securing": "Enable Protection - Active Securing",
  "Linda Email na Namba yako dhidi ya vitisho. Mfumo unaweza kurekodi tahadhari ndani ya App na kujaribu kutuma Email kulingana na usanidi uliopo. SMS bado haijawashwa; itaunganishwa baada ya kuweka API key salama ya mtoa huduma.": "Protect your email and phone number against threats. The system can record in-app alerts and attempt email delivery according to the current configuration. SMS is not enabled yet and requires a verified provider API key.",
  "Email inayolindwa:": "Protected email:",
  "Namba inayolindwa:": "Protected phone number:",
  "Email ya Dharura:": "Emergency email:",
  "Email ya kulindwa": "Email to protect",
  "Email ya dharura (ya kupokea alert)": "Emergency email (receives alerts)",
  "Namba ya kulindwa": "Phone number to protect",
  "Namba ya dharura (ya kupokea SMS)": "Emergency phone number (receives SMS)",
  "Wasifu Wangu": "My Profile",
  "Simu Zangu": "My Phones",
  "Zilizopotea": "Lost",
  "Zilizopatikana": "Found",
  "Jina lako": "Your name",
  "Badilisha Wasifu": "Edit Profile",
  "Wasifu umehifadhiwa!": "Profile saved!",
  "Ruhusu location ili tukulinde simu yako ikipotea": "Allow location so we can help protect your phone if it is lost",
  "Rudi Dashboard": "Return to Dashboard",
  "Simu Zilizopotea na Zilizopatikana": "Lost and Found Phones",
  "Zawadi:": "Reward:",
  "Location:": "Location:",
  "IMEI ya simu yako (tarakimu 15)": "Your phone's IMEI (15 digits)",
  "Fuatilia Simu Yangu": "Track My Phone",
  "Uko offline kidogo - inaonyesha data ya mwisho iliyohifadhiwa.": "You are offline - showing the last saved data.",
  "Unaangalia taarifa zilizohifadhiwa kwenye kifaa. Zitasasishwa mtandao ukipatikana.": "Viewing information saved on this device. It will sync when internet is available.",
};

interface LanguageContextValue {
  language: AppLanguage;
  setLanguage: (language: AppLanguage) => Promise<void>;
  t: (swahiliText: string) => string;
  languageLoading: boolean;
}

const LanguageContext = createContext<LanguageContextValue>({
  language: "Kiswahili",
  setLanguage: async () => undefined,
  t: (value) => value,
  languageLoading: true,
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>("Kiswahili");
  const [languageLoading, setLanguageLoading] = useState(true);

  useEffect(() => {
    let stopProfile: (() => void) | undefined;
    const stopAuth = onAuthStateChanged(auth, (user) => {
      stopProfile?.();
      stopProfile = undefined;
      if (!user) {
        setLanguageState("Kiswahili");
        setLanguageLoading(false);
        return;
      }
      setLanguageLoading(true);
      stopProfile = onSnapshot(
        doc(db, "users", user.uid),
        (snapshot) => {
          const saved = snapshot.data()?.lang;
          setLanguageState(saved === "English" ? "English" : "Kiswahili");
          setLanguageLoading(false);
        },
        (error) => {
          console.error("Could not sync SimuSalama language preference", error);
          setLanguageLoading(false);
        },
      );
    });
    return () => {
      stopProfile?.();
      stopAuth();
    };
  }, []);

  const setLanguage = async (nextLanguage: AppLanguage) => {
    const user = auth.currentUser;
    if (!user) throw new Error("Sign in is required to save the language preference.");
    const previous = language;
    setLanguageState(nextLanguage);
    try {
      await setDoc(doc(db, "users", user.uid), { lang: nextLanguage }, { merge: true });
    } catch (error) {
      setLanguageState(previous);
      throw error;
    }
  };

  const value = useMemo<LanguageContextValue>(() => ({
    language,
    setLanguage,
    t: (swahiliText: string) => language === "English" ? (translations[swahiliText] || swahiliText) : swahiliText,
    languageLoading,
  }), [language, languageLoading]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}
