import { useEffect, useMemo, useState } from "react";
import { apiUrl } from "../api";
import { useLanguage } from "../context/LanguageContext";
import { addDoc, collection, doc, limit, onSnapshot, orderBy, query, updateDoc, setDoc, serverTimestamp, where, writeBatch } from "firebase/firestore";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { MapContainer, Marker, Popup, TileLayer } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { auth, db } from "../firebase";
import AdminIrisChat from "../components/ai/AdminIrisChat";
import SimuSalamaCommandCenter from "../components/SimuSalamaCommandCenter";
import IrisAgent from "../components/IrisAgent";
import SimuSalamaLoader from "../components/SimuSalamaLoader";

const ADMIN_EMAIL = "jacobsilondwa10@gmail.com";
const PAYMENT_NUMBER = "0758077649";

type Tab = "overview" | "live" | "cases" | "devices" | "users" | "shops" | "payments" | "protection" | "alerts" | "iris" | "agent" | "mfumo";

const statusLabel = (status?: string) => {
  if (status === "tracking") return "tracking";
  if (status === "found" || status === "recovered") return "found";
  if (status === "pending" || status === "lost" || !status) return "lost";
  if (status === "safe" || status === "registered") return "registered";
  return status;
};
const createdAtMillis = (value: any) => {
  const date = value?.toDate ? value.toDate() : new Date(value || 0);
  return Number.isNaN(date.getTime()) ? 0 : date.getTime();
};

const isCoordinate = (value: unknown) =>
  value !== null && value !== undefined && String(value).trim() !== "" && Number.isFinite(Number(value));

const hasGps = (latitude: unknown, longitude: unknown) =>
  isCoordinate(latitude) && isCoordinate(longitude);

const markerIcon = (status: string) => {
  const color = status === "found" ? "#16a34a"
    : status === "tracking" ? "#2563eb"
      : status === "registered" ? "#7c3aed" : "#dc2626";
  return L.divIcon({
    className: "",
    html: `<span style="display:block;width:18px;height:18px;border:3px solid white;border-radius:50%;background:${color};box-shadow:0 1px 5px #000"></span>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
};

export default function AdminCommandCenter() {
  const { t } = useLanguage();
  const [users, setUsers] = useState<any[]>([]);
  const [phones, setPhones] = useState<any[]>([]);
  const [registeredPhones, setRegisteredPhones] = useState<any[]>([]);
  const [shops, setShops] = useState<any[]>([]);
  const [liveLocationDocs, setLiveLocationDocs] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [tab, setTab] = useState<Tab>("overview");
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [locationFilter, setLocationFilter] = useState<"all" | "lost" | "tracking" | "found" | "registered">("all");
  const [locationSearch, setLocationSearch] = useState("");
  const [caseFilter, setCaseFilter] = useState<"all" | "lost" | "tracking" | "found" | "recovered">("all");
  const [protectedList, setProtectedList] = useState<any[]>([]);
  // UKWELI: State ya kuangalia tu - hakuna state ya kuandika Alert
  const [alerts, setAlerts] = useState<any[]>([]);
  const [protectionRequests, setProtectionRequests] = useState<any[]>([]);
  const [dataErrors, setDataErrors] = useState<string[]>([]);
  const [deletingPhoneId, setDeletingPhoneId] = useState("");
  const [phoneDeleteMessage, setPhoneDeleteMessage] = useState("");
  const [deleteUserBusyId, setDeleteUserBusyId] = useState("");
  const [deleteUserMessage, setDeleteUserMessage] = useState("");

  useEffect(() => {
    let timer: number | undefined;
    let stopped = false;
    let loadingData = false;
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (timer !== undefined) window.clearInterval(timer);
      if (!user || user.email !== ADMIN_EMAIL) {
        window.location.href = "/login";
        return;
      }
      setIsAdmin(true);

      const loadData = async () => {
        if (loadingData || stopped) return;
        loadingData = true;
        const collectionNames = [
          "users", "lostPhones", "phones", "blockedShops", "live_locations",
          "payments", "protectedAccounts", "alerts", "protectionRequests",
          "notifications", "irisAgentLogs",
        ];
        let serverCollections: Record<string, any[]> = {};
        const failedOnServer = new Set<string>();
        const serverErrorMessages: string[] = [];
        let backendError = "";

        try {
          const idToken = await user.getIdToken();
          const response = await fetch(apiUrl("/api/iris-admin-data"), {
            method: "GET",
            headers: { Authorization: `Bearer ${idToken}` },
            cache: "no-store",
          });
          const result = await response.json().catch(() => ({}));
          if (!response.ok || !result.success) {
            backendError = result.error || `Imeshindwa kupakia data (HTTP ${response.status}).`;
            collectionNames.forEach((name) => failedOnServer.add(name));
          } else {
            serverCollections = result.collections || {};
            (result.collectionErrors || []).forEach((item: any) => {
              failedOnServer.add(item.name);
              serverErrorMessages.push(`${item.name}: ${item.error || "Firestore read failed."}`);
            });
            collectionNames.forEach((name) => {
              if (!Array.isArray(serverCollections[name])) failedOnServer.add(name);
            });
          }
        } catch (error) {
          backendError = error instanceof Error ? error.message : "Backend haikupatikana.";
          collectionNames.forEach((name) => failedOnServer.add(name));
        }

        // Do not retry failed server reads through the browser SDK. During a
        // Firestore quota incident that fallback multiplies reads and worsens
        // the outage. Keep the last successful snapshot for failed collections.
        if (stopped) {
          loadingData = false;
          return;
        }
        const rows = (name: string) => Array.isArray(serverCollections[name]) ? serverCollections[name] : [];
        if (!failedOnServer.has("users")) setUsers(rows("users"));
        if (!failedOnServer.has("lostPhones")) setPhones(rows("lostPhones"));
        if (!failedOnServer.has("phones")) setRegisteredPhones(rows("phones"));
        if (!failedOnServer.has("blockedShops")) setShops(rows("blockedShops"));
        if (!failedOnServer.has("live_locations")) setLiveLocationDocs(rows("live_locations"));
        if (!failedOnServer.has("payments")) setPayments(rows("payments"));
        if (!failedOnServer.has("protectedAccounts")) setProtectedList(rows("protectedAccounts"));
        if (!failedOnServer.has("alerts")) setAlerts(rows("alerts").sort((x: any, y: any) => createdAtMillis(y.createdAt) - createdAtMillis(x.createdAt)));
        if (!failedOnServer.has("protectionRequests")) setProtectionRequests(rows("protectionRequests").sort((x: any, y: any) => createdAtMillis(y.createdAt) - createdAtMillis(x.createdAt)));
        setDataErrors([
          ...(backendError ? [`Backend: ${backendError}`] : []),
          ...serverErrorMessages,
          ...([...failedOnServer].filter((name) => !serverErrorMessages.some((message) => message.startsWith(`${name}:`))).map((name) => `${name}: data haikupatikana.`)),
        ]);
        setLoading(false);
        loadingData = false;
      };

      void loadData();
      timer = window.setInterval(() => { if (document.visibilityState === "visible") void loadData(); }, 180000);
    });
    return () => {
      stopped = true;
      if (timer !== undefined) window.clearInterval(timer);
      unsubAuth();
    };
  }, []);

  const allPhones = useMemo(() => {
    // IMEI is not globally unique across accounts. Merge a report with its
    // registered device only inside the same owner boundary; never let one
    // user's record overwrite another user's phone.
    const records = new Map<string, any>();
    const identity = (phone: any) => {
      const ownerId = String(phone.userId || phone.ownerId || "");
      const imei = String(phone.imei || "").replace(/\\D/g, "");
      const linkedPhoneId = String(phone.phoneId || "");
      return ownerId + ":" + (imei ? "imei:" + imei : linkedPhoneId ? "phone:" + linkedPhoneId : "doc:" + String(phone.id || ""));
    };
    for (const phone of registeredPhones) {
      const key = identity(phone);
      records.set(key, { ...phone, phoneDocId: phone.id, isRegistered: true });
    }
    for (const phone of phones) {
      const key = identity(phone);
      const registered = records.get(key);
      records.set(key, {
        ...registered,
        ...phone,
        id: phone.id,
        phoneDocId: registered?.phoneDocId || phone.phoneId || (phone.isRegistered ? phone.id : null),
        isRegistered: Boolean(registered || phone.status === "registered"),
        userId: phone.userId || registered?.userId,
        ownerId: phone.ownerId || registered?.ownerId,
        userName: phone.userName || phone.ownerName || registered?.userName || registered?.ownerName || "",
        userEmail: phone.userEmail || registered?.userEmail || "",
        brand: phone.brand || registered?.brand || "",
        model: phone.model || phone.phoneModel || registered?.model || registered?.phoneModel || "",
        imei: phone.imei || registered?.imei || "",
      });
    }
    return [...records.values()].sort((a, b) =>
      createdAtMillis(b.registeredAt || b.createdAt || b.updatedAt)
      - createdAtMillis(a.registeredAt || a.createdAt || a.updatedAt));
  }, [phones, registeredPhones]);

  const recovered = allPhones.filter((p) => p.status === "found" || p.status === "recovered").length;
  const tracking = allPhones.filter((p) => p.status === "tracking" || p.trackingStatus === "active").length;
  const threats = shops.filter((p) => p.blocked !== false).length;
  const pendingProtection = protectionRequests.filter((r) => r.status === "pending").length;
  // UKWELI: Hesabu ya Alerts za Mfumo tu - sio za Admin
  const systemAlerts = alerts.filter((a) => a.source === "system").length;

  const phoneLocations = useMemo(() => allPhones.map((phone) => {
    const matchingUser = users.find((u) => u.id === (phone.userId || phone.ownerId));
    const liveLocation = liveLocationDocs.find((live) => live.id === (phone.userId || phone.ownerId));
    const latitude = phone.latitude ?? phone.lat ?? liveLocation?.latitude ?? liveLocation?.lat ?? matchingUser?.latitude ?? matchingUser?.lat;
    const longitude = phone.longitude ?? phone.lng ?? liveLocation?.longitude ?? liveLocation?.lng ?? matchingUser?.longitude ?? matchingUser?.lng;
    return {
      ...phone,
      userName: phone.userName || phone.ownerName || matchingUser?.name || matchingUser?.displayName || phone.userEmail || matchingUser?.email || "Mtumiaji",
      email: phone.userEmail || phone.email || matchingUser?.email || "",
      latitude,
      longitude,
      locationName: phone.location || phone.lastLocation || liveLocation?.locationName || liveLocation?.lastLocation || matchingUser?.lastLocation || matchingUser?.location || phone.lastSeen || "Location haijawekwa",
      lastSeen: phone.lastSeen || liveLocation?.updatedAt || matchingUser?.updatedAt || phone.updatedAt || phone.createdAt,
      normalizedStatus: statusLabel(phone.status),
    };
  }), [allPhones, users, liveLocationDocs]);
  const liveLocations = useMemo(() => {
    const userLocations = users
      .filter((user) => user.lastLocation || user.location || user.latitude || user.longitude)
      .filter((user) => !allPhones.some((phone) => phone.userId === user.id || phone.ownerId === user.id))
      .map((user) => ({
        id: `user-${user.id}`,
        userName: user.name || user.displayName || user.email || "Mtumiaji",
        brand: "",
        model: "",
        phoneModel: "",
        imei: "-",
        latitude: user.latitude ?? user.lat,
        longitude: user.longitude ?? user.lng,
        locationName: user.lastLocation || user.location || "Location haijawekwa",
        lastSeen: user.updatedAt || user.lastSeen,
        normalizedStatus: "tracking",
      }));
    const watchedLocations = liveLocationDocs
      .filter((live) => !phoneLocations.some((phone) => phone.userId === live.id || phone.ownerId === live.id))
      .map((live) => ({
        id: `live-${live.id}`,
        userName: live.name || "Mtumiaji",
        brand: "",
        model: "",
        phoneModel: "",
        imei: "-",
        latitude: live.latitude ?? live.lat,
        longitude: live.longitude ?? live.lng,
        locationName: live.locationName || live.lastLocation || "Live GPS",
        lastSeen: live.updatedAt,
        normalizedStatus: "tracking",
      }));
    return [...phoneLocations, ...userLocations, ...watchedLocations];
  }, [phoneLocations, allPhones, users, liveLocationDocs]);

  const filteredLocations = liveLocations.filter((phone) => {
    if (locationFilter !== "all" && phone.normalizedStatus !== locationFilter) return false;
    const search = locationSearch.trim().toLowerCase();
    if (!search) return true;
    return String(phone.imei || "").toLowerCase().includes(search)
      || String(phone.userName || "").toLowerCase().includes(search)
      || String(phone.brand || "").toLowerCase().includes(search)
      || String(phone.model || "").toLowerCase().includes(search);
  });

  const filteredCases = allPhones.filter((phone) => caseFilter === "all"
    || (caseFilter === "recovered" ? phone.status === "recovered" : statusLabel(phone.status) === caseFilter));

  const formatTime = (value: any) => {
    if (!value) return "-";
    const date = value.toDate ? value.toDate() : new Date(value);    return Number.isNaN(date.getTime()) ? "-" : date.toLocaleString("sw-TZ");
  };

  const deleteUserAccount = async (targetUser: any) => {
    const targetEmail = String(targetUser.email || "").trim().toLowerCase();
    const hasName = Boolean(String(targetUser.name || targetUser.displayName || "").trim());
    const deleteUnnamed = !hasName;
    if (!targetUser.id || targetEmail === ADMIN_EMAIL.toLowerCase()) {
      setDeleteUserMessage("Akaunti hii haiwezi kufutwa kupitia sehemu hii.");
      return;
    }
    if (deleteUnnamed) {
      if (!window.confirm(`Akaunti hii haina jina la mtumiaji. Unataka kuifuta moja kwa moja pamoja na data zake zote zinazohusiana? UID: ${targetUser.id}. Hatua hii haiwezi kurudishwa.`)) return;
    } else {
      if (!targetEmail) {
        setDeleteUserMessage("Akaunti hii ina jina lakini haina email ya kuthibitisha; haijafutwa.");
        return;
      }
      const typedEmail = window.prompt(`Ili kufuta akaunti ya ${targetEmail}, andika email hiyo kamili kuthibitisha:`);
      if (!typedEmail || typedEmail.trim().toLowerCase() !== targetEmail) {
        setDeleteUserMessage("Uthibitisho haujalingana. Hakuna akaunti iliyofutwa.");
        return;
      }
      if (!window.confirm(`Una uhakika? Akaunti ya ${targetEmail} na data zake zinazohusiana zitafutwa kabisa. Hatua hii haiwezi kurudishwa.`)) return;
    }
    setDeleteUserBusyId(targetUser.id);
    setDeleteUserMessage("");
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) throw new Error("Kikao cha Admin kimeisha. Ingia tena.");
      const response = await fetch(apiUrl("/api/admin-delete-user"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await currentUser.getIdToken()}` },
        body: JSON.stringify({ userId: targetUser.id, confirmEmail: deleteUnnamed ? "" : targetEmail, deleteUnnamed }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) throw new Error(result.error || "Imeshindikana kufuta akaunti.");
      setUsers((current) => current.filter((item) => item.id !== targetUser.id));
      setPhones((current) => current.filter((item) => item.userId !== targetUser.id && item.ownerId !== targetUser.id));
      setRegisteredPhones((current) => current.filter((item) => item.userId !== targetUser.id && item.ownerId !== targetUser.id));
      setLiveLocationDocs((current) => current.filter((item) => item.id !== targetUser.id));
      setPayments((current) => current.filter((item) => item.userId !== targetUser.id && item.ownerId !== targetUser.id));
      setDeleteUserMessage(`Akaunti ${targetEmail} imefutwa. Rekodi ${result.deletedDocuments || 0} zimeondolewa.`);
    } catch (error) {
      setDeleteUserMessage(error instanceof Error ? error.message : "Imeshindikana kufuta akaunti.");
    } finally {
      setDeleteUserBusyId("");
    }
  };

  const toggleShop = async (shop: any) => {
    await updateDoc(doc(db, "blockedShops", shop.id), {
      blocked: !shop.blocked,
      updatedAt: serverTimestamp(),
    });
  };  const notifyOwner = async (phone: any, title: string, message: string) => {
    const ownerId = phone.userId || phone.ownerId;
    if (!ownerId) return;
    await addDoc(collection(db, "notifications"), {
      userId: ownerId,
      ownerId,
      phoneId: phone.id,
      title,
      message,
      type: "tracking",
      read: false,
      createdAt: serverTimestamp(),
    });
  };

  const startTracking = async (phone: any) => {
    const fields = { status: "tracking", trackingStatus: "active", trackingApprovedAt: serverTimestamp(), updatedAt: serverTimestamp() };
    const ownerId = phone.userId || phone.ownerId;
    if (phone.phoneDocId) await updateDoc(doc(db, "phones", phone.phoneDocId), fields);
    const reports = phones.filter((item) => item.imei === phone.imei && (item.userId === ownerId || item.ownerId === ownerId));
    await Promise.all(reports.map((item) => updateDoc(doc(db, "lostPhones", item.id), fields)));
    await notifyOwner(phone, "Tracking imeidhinishwa", "Msimamizi ameidhinisha tracking. Location itatumwa na app iliyo kwenye simu husika ikiwa online na GPS imewashwa.");
  };

  const approveTrackingByImei = async (imei: string) => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error("Kikao cha msimamizi kimeisha. Ingia tena.");
    const idToken = await currentUser.getIdToken();
    const response = await fetch(apiUrl("/api/iris-command"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ action: "approve_tracking", imei }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) {
      throw new Error(result.error || `Backend imeshindwa kuidhinisha tracking (HTTP ${response.status}).`);
    }
  };

  const deleteRegisteredPhone = async (phone: any) => {
    const imei = String(phone.imei || "").trim();
    if (!phone.id || !imei) {
      setPhoneDeleteMessage(t("Simu hii haina IMEI au kitambulisho halali; haijaondolewa."));
      return;
    }
    const confirmation = window.prompt(
      t("Ili kuthibitisha kufuta simu hii na location history yake, andika IMEI yote:") + "\n" + imei
    );
    if (confirmation === null) return;
    if (confirmation.trim() !== imei) {
      setPhoneDeleteMessage(t("IMEI haijalingana. Hakuna rekodi iliyofutwa."));
      return;
    }
    if (!window.confirm(t("Una uhakika? Simu hii, ripoti zake zilizounganishwa na location history yake vitaondolewa kabisa. Akaunti ya mmiliki na simu zake nyingine havitafutwa."))) return;

    setDeletingPhoneId(phone.id);
    setPhoneDeleteMessage("");
    try {
      const admin = auth.currentUser;
      if (!admin || admin.email !== ADMIN_EMAIL) throw new Error(t("Kikao cha Admin hakipo. Ingia tena."));
      const idToken = await admin.getIdToken();
      const response = await fetch(apiUrl("/api/iris-command"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({ action: "delete_registered_phone", phoneDocId: phone.id }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) throw new Error(result.error || t("Imeshindwa kufuta simu."));
      const ownerId = String(phone.userId || phone.ownerId || "");
      setRegisteredPhones((items) => items.filter((item) => item.id !== phone.id));
      setPhones((items) => items.filter((item) =>
        item.id !== phone.id && item.phoneId !== phone.id
        && !(String(item.imei || "").trim() === imei
          && (!ownerId || String(item.userId || item.ownerId || "") === ownerId))
      ));
      setPhoneDeleteMessage(
        t("Simu imeondolewa.") + ` ${result.deletedRecords || 0} ` + t("rekodi zimefutwa; location points:") + ` ${result.deletedLocationPoints || 0}.`
      );
    } catch (error) {
      setPhoneDeleteMessage(error instanceof Error ? error.message : t("Hitilafu imetokea wakati wa kufuta simu."));
    } finally {
      setDeletingPhoneId("");
    }
  };

  const sendAnnouncementByIris = async (userIds: string[], message: string) => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error("Kikao cha msimamizi kimeisha. Ingia tena.");
    const idToken = await currentUser.getIdToken();
    const response = await fetch(apiUrl("/api/iris-command"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ action: "send_announcement", userIds, message }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) {
      throw new Error(result.error || `Backend imeshindwa kutuma tangazo (HTTP ${response.status}).`);
    }
    return Number(result.sent) || 0;
  };

  const blockPhone = async (phone: any) => {
    const fields = { status: "blocked", trackingStatus: "rejected", updatedAt: serverTimestamp() };
    if (phone.phoneDocId) await updateDoc(doc(db, "phones", phone.phoneDocId), fields);
    const reports = phones.filter((item) => item.imei === phone.imei);
    await Promise.all(reports.map((item) => updateDoc(doc(db, "lostPhones", item.id), fields)));
    const existing = shops.some((shop) => shop.imei === phone.imei);
    if (!existing) {
      await addDoc(collection(db, "blockedShops"), {
        imei: phone.imei,
        phoneId: phone.phoneDocId || phone.id,
        ownerId: phone.userId || phone.ownerId || "",
        blocked: true,
        reason: "Simu imezuiwa na Msimamizi",
        createdAt: serverTimestamp(),
      });
    }
    await notifyOwner(phone, "Simu imezuiwa", "Msimamizi amezuiwa simu hii kwenye mfumo.");
  };

  const markFound = async (phone: any) => {
    const fields = { status: "found", trackingStatus: "rejected", foundAt: serverTimestamp(), updatedAt: serverTimestamp() };
    if (phone.phoneDocId) await updateDoc(doc(db, "phones", phone.phoneDocId), fields);
    const reports = phones.filter((item) => item.imei === phone.imei);
    await Promise.all(reports.map((item) => updateDoc(doc(db, "lostPhones", item.id), fields)));
    await notifyOwner(phone, "Simu imepatikana", "Msimamizi ameweka hali ya simu yako kuwa imepatikana.");
  };

  const grantFreePlan = async (user: any) => {
    await updateDoc(doc(db, "users", user.id), { plan: "admin_granted", paymentStatus: "free_granted", updatedAt: serverTimestamp() });
    await addDoc(collection(db, "notifications"), {
      userId: user.id,
      ownerId: user.id,
      title: "Ruhusa ya bure imeidhinishwa",
      message: "Msimamizi amekupa ufikiaji wa huduma za mpango wa juu.",
      type: "payment",
      read: false,
      createdAt: serverTimestamp(),
    });
  };

  const confirmPayment = async (payment: any) => {
    await updateDoc(doc(db, "payments", payment.id), { status: "paid", confirmedAt: serverTimestamp(), confirmedBy: ADMIN_EMAIL });
    if (payment.userId) {
      await updateDoc(doc(db, "users", payment.userId), { plan: "paid", paymentStatus: "paid", updatedAt: serverTimestamp() });
      await addDoc(collection(db, "notifications"), {
        userId: payment.userId,
        ownerId: payment.userId,
        title: "Malipo yamethibitishwa",
        message: "Mpango wa PAID umefunguliwa kwenye akaunti yako.",
        type: "payment",
        read: false,
        createdAt: serverTimestamp(),
      });
    }
  };

  const blockShop = async () => {
    const name = window.prompt("Jina la duka la kufunga");
    if (!name?.trim()) return;
    await setDoc(doc(collection(db, "blockedShops")), {
      name: name.trim(),
      blocked: true,
      createdAt: serverTimestamp(),
    });
  };

  // UKWELI: Kazi pekee ya Msimamizi hapa - KUBALI / KATAA ombi la Ulinzi. Baada ya hapo Mfumo unafanya kazi AUTO.
  // UKWELI: Baada ya Kubali, tunaandika protectedAccounts status=active - ndiyo injini ya auto (autoProtection.ts) inayoicheki kwenye Login.
  // Kama hakuna hii, auto haitafanya kazi - ndiyo maana hii ni muhimu, sio mapambo.
  const approveProtectionRequest = async (req: any) => {
    const emailsToProtect = [...new Set(
      (Array.isArray(req.emailsToProtect) && req.emailsToProtect.length
        ? req.emailsToProtect
        : [req.emailKulindwa || req.email || ""])
        .map((value: unknown) => String(value).trim().toLowerCase())
        .filter(Boolean)
    )];
    const emergencyEmail = String(req.emailDharura || req.emergencyEmail || "").trim().toLowerCase();
    const batch = writeBatch(db);
    batch.update(doc(db, "protectionRequests", req.id), {
      status: "approved",
      approvedAt: serverTimestamp(),
      approvedBy: ADMIN_EMAIL,
      updatedAt: serverTimestamp(),
    });
    // Stable request ID prevents duplicate active protection records on repeated approval clicks.
    batch.set(doc(db, "protectedAccounts", req.id), {
      userId: req.userId,
      userName: req.userName || "",
      userEmail: String(req.userEmail || "").trim().toLowerCase(),
      emailKulindwa: emailsToProtect[0] || "",
      emailsToProtect,
      nambaKulindwa: req.nambaKulindwa || "",
      emailDharura: emergencyEmail,
      emergencyEmail,
      status: "active",
      sourceRequestId: req.id,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    // Activation status, active protection record, and confirmation notification commit together.
    batch.set(doc(db, "notifications", `protection_approved_${req.id}`), {
      userId: req.userId,
      ownerId: req.userId,
      title: "Ombi la Ulinzi wa Email limekubaliwa",
      message: `Msimamizi amekubali ombi lako. Ulinzi wa email ${emailsToProtect.join(", ")} sasa umewashwa na Mfumo utakutumia Alert otomatiki tukio likitokea.`,
      type: "protection",
      source: "system",
      sender: "SimuSalama System",
      read: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  };

  const rejectProtectionRequest = async (req: any) => {
    await updateDoc(doc(db, "protectionRequests", req.id), { status: "rejected", updatedAt: serverTimestamp() });
    await addDoc(collection(db, "notifications"), {
      userId: req.userId,
      ownerId: req.userId,
      title: "Ombi la Ulinzi wa Email limekataliwa",
      message: `Ombi lako la kulinda email ${req.emailKulindwa || req.emailsToProtect?.join(", ") || ""} limekataliwa na Msimamizi.`,
      type: "protection",
      source: "system",
      sender: "SimuSalama System",
      read: false,
      createdAt: serverTimestamp(),
    });
  };

  // UKWELI: HAKUNA sendAdminAlert tena - imefutwa kabisa. Alert zinatengenezwa na autoProtection.ts kwenye Login, sio na Admin.

  if (loading) return <SimuSalamaLoader />;
  if (!isAdmin) return <div className="min-h-screen bg-black text-red-500 p-6 text-center font-bold">{t("Huna ruhusa. akaunti yenye ruhusa maalum pekee.")}</div>;

  const tabs: { id: Tab; label: string }[] = [
    { id: "overview", label: t("📊 Dashboard ya Admin") },
    { id: "iris", label: t("💬 Iris Admin") },
    { id: "agent", label: t("🤖 Iris Agent") },
    { id: "mfumo", label: t("🛡️ SimuSalama Command Center") },
    { id: "live", label: t("Live Locations") },
    { id: "cases", label: t("All Cases") },
    { id: "devices", label: t("Simu zilizosajiliwa") },
    { id: "users", label: t("Users") },
    { id: "shops", label: t("Shops") },
    { id: "payments", label: t("Payments") },
    { id: "protection", label: `${t("Ulinzi wa Email")}${pendingProtection ? ` (${pendingProtection})` : ""}` },
    { id: "alerts", label: `${t("Alerts")} (${alerts.length})` },
  ];

  const tabIcons: Record<Tab, string> = {
    overview: "▦", live: "⌖", cases: "▣", devices: "📱", users: "♙", shops: "▤",
    payments: "◇", protection: "⬡", alerts: "⚡", iris: "✦", agent: "🤖", mfumo: "🛡️",
  };

  return (
    <div className="simu-admin-shell min-h-screen text-white">
      <div className="simu-admin-layout">
        <aside className="simu-admin-sidebar" aria-label="Security navigation">
          <div className="simu-admin-brand">
            <div className="simu-admin-brand-mark">✦</div>
            <div>
              <strong>SimuSalama</strong>
              <span>{t("SECURITY PLATFORM")}</span>
            </div>
          </div>
          <div className="simu-admin-sidebar-label">{t("COMMAND MENU")}</div>
          <nav className="simu-admin-sidebar-nav">
            {tabs.map((item) => (
              <button key={item.id} type="button" onClick={() => setTab(item.id)} className={tab === item.id ? "active" : ""} aria-current={tab === item.id ? "page" : undefined}>
                <span className="simu-admin-nav-icon" aria-hidden="true">{tabIcons[item.id]}</span>
                <span>{item.label}</span>
                {item.id === "alerts" && alerts.length > 0 && <b className="simu-admin-nav-count">{alerts.length}</b>}
              </button>
            ))}
          </nav>
          <div className="simu-admin-sidebar-foot">
            <span className="simu-admin-online-dot" />
            <div><strong>{t("Mfumo unafanya kazi")}</strong><small>SimuSalama v2</small></div>
          </div>
        </aside>

        <main className="simu-admin-main">
          <header className="simu-admin-topbar">
            <div className="simu-admin-breadcrumb"><span>SIMUSALAMA</span><i>/</i> {t("SECURITY COMMAND CENTER")}</div>
            <div className="simu-admin-top-actions">
              <span className="simu-admin-live-pill"><span className="simu-admin-online-dot" /> {t("Mfumo unafanya kazi")}</span>
              <button type="button" className="simu-admin-protect-button" onClick={() => (window.location.href = "/weka-ulinzi")}>{t("♢ Weka Ulinzi")}</button>
              <button type="button" className="simu-admin-logout-button" onClick={async () => { await signOut(auth); window.location.href = "/login"; }}>{t("Toka")}</button>
            </div>
          </header>

          {dataErrors.length > 0 && (
            <div role="status" className="mx-4 mt-3 rounded-xl border border-amber-700 bg-amber-950/60 p-3 text-xs text-amber-100">
              <strong>{t("Baadhi ya data haikupatikana kupitia backend:")}</strong>
              <ul className="mt-1 list-disc pl-5">{dataErrors.map((item, index) => <li key={index}>{item}</li>)}</ul>
            </div>
          )}

          <div className="simu-admin-mobile-nav" aria-label="Security sections">
            {tabs.map((item) => (
              <button key={item.id} type="button" onClick={() => setTab(item.id)} className={tab === item.id ? "active" : ""}>
                <span aria-hidden="true">{tabIcons[item.id]}</span>{item.label}
              </button>
            ))}
          </div>

          <section className="simu-admin-content">
            <div className="simu-admin-hero">
              <div className="simu-admin-hero-copy">
                <span className="simu-admin-eyebrow">{t("SECURITY OPERATIONS / LIVE MONITORING")}</span>
                <h1>{t("Security Command Center")}</h1>
                <p>{t("Dhiti, fuatilia na linda mfumo wote wa SimuSalama.")}</p>
              </div>
              <div className="simu-admin-hero-status">
                <span className="simu-admin-hero-shield">⬡</span>
                <div><strong>{t("SECURE CONTROL")}</strong><small>{ADMIN_EMAIL}</small></div>
              </div>
            </div>

        {tab === "overview" && (
          <div>
            <div className="simu-admin-metrics grid grid-cols-2 md:grid-cols-5 gap-3 mt-4">
              {[
                ["Total Cases", allPhones.length, "text-white"],
                ["Watumiaji", users.length, "text-white"],
                ["Recovered", recovered, "text-green-400"],
                ["Tracking", tracking, "text-blue-400"],
                ["Threats Blocked", threats, "text-red-400"],
              ].map(([label, value, color]) => (
                <div key={String(label)} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 text-center">
                  <p className={`text-3xl font-bold ${color}`}>{value}</p>
                  <p className="text-xs text-gray-400 mt-1">{label}</p>
                </div>
              ))}
            </div>
            <div className="simu-admin-alert-cards grid md:grid-cols-2 gap-3 mt-3">
              <div className="bg-zinc-900 border border-amber-800 rounded-2xl p-4">
                <p className="text-3xl font-bold text-amber-400">{pendingProtection}</p>
                <p className="text-xs text-gray-400 mt-1">{t("Maombi ya Ulinzi wa Email - Pending (Admin anaruhusu)")}</p>
                <button onClick={() => setTab("protection")} className="mt-3 bg-amber-600 px-4 py-2 rounded-xl text-sm font-bold">{t("Fungua Maombi")}</button>
              </div>
              <div className="bg-zinc-900 border border-green-800 rounded-2xl p-4">
                <p className="text-3xl font-bold text-green-400">{systemAlerts}</p>
                <p className="text-xs text-gray-400 mt-1">{t("Alerts za Mfumo (source = system) - Msimamizi anaangalia tu")}</p>
                <button onClick={() => setTab("alerts")} className="mt-3 bg-green-600 px-4 py-2 rounded-xl text-sm font-bold">{t("Fungua Alerts za Mfumo")}</button>
              </div>
            </div>
            <div className="simu-admin-protection bg-zinc-900 border border-green-800 rounded-2xl p-4 mt-4">
              <h2 className="font-bold">{t("🛡️ Weka Ulinzi - Active Securing")}</h2>
              <p className="text-sm text-gray-400 mt-1">{t("Linda Email na Namba yako. Alert inatumwa na Mfumo wenyewe ndani ya App + Email ya Dharura nje. Ulinzi uliowashwa:") } {protectedList.length}</p>
              <button onClick={() => (window.location.href = "/weka-ulinzi")} className="mt-3 bg-green-600 px-4 py-2 rounded-xl text-sm font-bold">{t("Fungua Weka Ulinzi")}</button>
              <div className="mt-3 space-y-2 max-h-40 overflow-y-auto">
                {protectedList.slice(0, 5).map((p) => (
                  <div key={p.id} className="bg-zinc-950 p-3 rounded-xl text-sm">
                    <p className="font-bold">{p.emailKulindwa || "-"} • {p.nambaKulindwa || "-"}</p>
                    <p className="text-xs text-gray-400">Dharura: {p.emailDharura || "-"} • Status: {p.status || "active"}</p>
                  </div>
                ))}
                {protectedList.length === 0 && <p className="text-sm text-gray-500">{t("Hakuna ulinzi uliowashwa bado.")}</p>}
              </div>
            </div>
            <div className="simu-admin-lower-grid grid md:grid-cols-2 gap-4 mt-4">
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
                <h2 className="font-bold">{t("Live Locations")}</h2>
                <p className="text-3xl font-bold text-green-400 mt-2">{liveLocations.length}</p>
                <button onClick={() => setTab("live")} className="mt-3 bg-red-600 px-4 py-2 rounded-xl text-sm font-bold">{t("Fungua Live Locations")}</button>
              </div>
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
                <h2 className="font-bold">{t("Kesi za hivi karibuni")}</h2>
                <div className="mt-3 space-y-2 max-h-64 overflow-y-auto">
                  {allPhones.slice(0, 8).map((phone) => (
                    <div key={phone.id} className="bg-zinc-950 p-3 rounded-xl text-sm">
                      <p className="font-bold">{phone.brand || ""} {phone.model || phone.phoneModel || "Simu"}</p>
                      <p className="text-xs text-gray-400">IMEI: {phone.imei || "-"} • {phone.isRegistered ? "Registered - Real Format" : statusLabel(phone.status)}</p>
                      <AttestationLabel phone={phone} />
                    </div>
                  ))}
                  {allPhones.length === 0 && <p className="text-sm text-gray-500">{t("Hakuna kesi bado.")}</p>}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === "live" && (
          <div className="mt-4">
            <div className="flex flex-col md:flex-row gap-3">
              <input value={locationSearch} onChange={(e) => setLocationSearch(e.target.value)} placeholder={t("Tafuta kwa IMEI, jina au modeli")} className="flex-1 p-3 rounded-xl bg-zinc-950 border border-zinc-700 outline-none" />
              <div className="flex gap-2 overflow-x-auto">
                {(["all", "lost", "tracking", "found", "registered"] as const).map((filter) => (
                  <button key={filter} onClick={() => setLocationFilter(filter)} className={`px-3 py-2 rounded-xl text-xs font-bold ${locationFilter === filter ? "bg-red-600" : "bg-zinc-900 border border-zinc-800"}`}>
                    {filter === "all" ? "Show All" : filter === "lost" ? "Lost Only" : filter === "tracking" ? "Tracking Only" : filter === "found" ? "Found" : "Registered"}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-4 mt-4">
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
                <h2 className="font-bold">{t("Ramani ya maeneo ndani ya mfumo")}</h2>
                <p className="text-sm text-gray-400 mt-1">{t("Lost: nyekundu • Tracking: bluu • Found: kijani • Registered: zambarau")}</p>
                <div className="h-[420px] mt-3 rounded-xl overflow-hidden">
                  <MapContainer center={[-6.7924, 39.2083]} zoom={6} style={{ height: "100%", width: "100%" }}>
                    <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors" />
                    {filteredLocations.filter((phone) => hasGps(phone.latitude, phone.longitude)).map((phone) => (
                      <Marker key={phone.id} position={[Number(phone.latitude), Number(phone.longitude)]} icon={markerIcon(phone.normalizedStatus)}>
                        <Popup>
                          <strong>{phone.userName}</strong><br />
                          {phone.brand || ""} {phone.model || phone.phoneModel || "Simu"}<br />
                          IMEI: {phone.imei || "-"}<br />
                          Mahali: {phone.locationName}<br />
                          Hali: {phone.normalizedStatus}<br />
                          Mwisho: {formatTime(phone.lastSeen)}
                        </Popup>
                      </Marker>
                    ))}
                  </MapContainer>
                </div>
                <p className="text-xs text-gray-400 mt-2">{filteredLocations.filter((phone) => hasGps(phone.latitude, phone.longitude)).length} kati ya {filteredLocations.length} rekodi zina GPS. Rekodi zisizo na GPS bado zinaonekana kwenye orodha hapa chini.</p>
              </div>              <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
                {filteredLocations.map((phone) => (
                  <div key={phone.id} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
                    <div className="flex justify-between gap-3">
                      <div>
                        <p className="font-bold">{phone.userName}</p>
                        <p className="text-sm text-gray-300">{phone.brand || ""} {phone.model || phone.phoneModel || "Simu"}</p>
                      </div>
                      <span className="h-fit px-2 py-1 rounded-full text-xs font-bold bg-zinc-800">{phone.normalizedStatus}</span>
                    </div>
                    <p className="text-xs text-gray-400 mt-2">IMEI: {phone.imei || "-"}</p>
                    <p className="text-xs text-gray-400">Last Location: {phone.locationName}</p>
                    {phone.isRegistered && <p className="text-xs text-purple-300 mt-1">Registered - Real Format • GSMA haijathibitishwa</p>}
                    <AttestationLabel phone={phone} />
                    {hasGps(phone.latitude, phone.longitude) ? (
                      <p className="text-xs text-gray-400">Lat/Lng: {phone.latitude}, {phone.longitude}</p>
                    ) : <p className="text-xs text-yellow-400 mt-1">Location text only - no GPS yet</p>}
                    <p className="text-xs text-gray-500 mt-1">Last Seen: {formatTime(phone.lastSeen)}</p>
                    <PhoneLocationTimeline phoneId={phone.phoneDocId || phone.id} imei={phone.imei} />
                    {phone.status === "pending" || phone.status === "lost" || phone.isRegistered ? (
                      <div className="flex flex-wrap gap-2 mt-3">
                        <button onClick={() => void startTracking(phone)} className="bg-green-700 px-3 py-2 rounded-lg text-xs font-bold">Start Tracking</button>
                        <button onClick={() => void blockPhone(phone)} className="bg-red-700 px-3 py-2 rounded-lg text-xs font-bold">Block Phone</button>
                        <button onClick={() => void markFound(phone)} className="bg-blue-700 px-3 py-2 rounded-lg text-xs font-bold">Mark Found</button>
                      </div>
                    ) : null}
                  </div>
                ))}
                {filteredLocations.length === 0 && <p className="text-sm text-gray-500 text-center py-8">{t("Hakuna location zinazolingana na kichujio.")}</p>}
              </div>
            </div>
          </div>
        )}
        {tab === "cases" && (
          <div className="mt-4">
            <div className="flex gap-2 overflow-x-auto">
              {(["all", "lost", "tracking", "found", "recovered"] as const).map((filter) => (
                <button key={filter} onClick={() => setCaseFilter(filter)} className={`px-3 py-2 rounded-xl text-xs font-bold ${caseFilter === filter ? "bg-red-600" : "bg-zinc-900 border border-zinc-800"}`}>{filter === "all" ? "All" : filter}</button>
              ))}
            </div>
            <div className="grid md:grid-cols-2 gap-3 mt-4">
              {filteredCases.map((phone) => (
                <div key={phone.id} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
                  <p className="font-bold">{phone.brand || ""} {phone.model || phone.phoneModel || "Simu"}</p>
                  <p className="text-sm text-gray-400">IMEI: {phone.imei || "-"}</p>
                  <p className="text-sm text-gray-400">Mahali: {phone.location || phone.lastLocation || phone.lastSeen || "-"}</p>
                  <p className="text-sm text-gray-400">Status: {phone.isRegistered ? "Registered - Real Format" : statusLabel(phone.status)}</p>
                  <p className="text-sm text-gray-400">User ID: {phone.userId || "-"}</p>
                  <AttestationLabel phone={phone} />
                  <PhoneLocationTimeline phoneId={phone.phoneDocId || phone.id} imei={phone.imei} />
                  <div className="flex flex-wrap gap-2 mt-3">
                    <button onClick={() => void startTracking(phone)} className="bg-green-700 px-3 py-2 rounded-lg text-xs font-bold">Start Tracking</button>
                    <button onClick={() => void blockPhone(phone)} className="bg-red-700 px-3 py-2 rounded-lg text-xs font-bold">Block Phone</button>
                    <button onClick={() => void markFound(phone)} className="bg-blue-700 px-3 py-2 rounded-lg text-xs font-bold">Mark Found</button>
                  </div>
                </div>
              ))}
              {filteredCases.length === 0 && <p className="text-sm text-gray-500">{t("Hakuna kesi.")}</p>}
            </div>
          </div>
        )}

        {tab === "devices" && (
          <div className="mt-4 space-y-4">
            <div className="rounded-2xl border border-amber-700/50 bg-amber-950/30 p-4">
              <h2 className="font-bold text-amber-200">{t("Usimamizi wa simu zilizosajiliwa")}</h2>
              <p className="mt-1 text-sm text-gray-300">{t("Chagua simu isiyohitajika na uifute. Mfumo utaondoa rekodi ya usajili, ripoti zinazohusiana na location history ya simu hiyo pekee. Akaunti ya mtumiaji na simu zake nyingine hazitaguswa.")}</p>
              <p className="mt-2 text-xs text-amber-300">{t("Tahadhari: kufuta huku hakuwezi kutenduliwa. Utatakiwa kuandika IMEI nzima kuthibitisha.")}</p>
            </div>
            {phoneDeleteMessage && <p role="status" className="rounded-xl border border-slate-700 bg-slate-900 p-3 text-sm text-cyan-200">{phoneDeleteMessage}</p>}
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-bold">{t("Simu zilizosajiliwa")}</h3>
              <span className="rounded-full bg-slate-800 px-3 py-1 text-xs">{registeredPhones.length} {t("jumla")}</span>
            </div>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {registeredPhones.map((phone) => {
                const owner = users.find((user) => user.id === (phone.userId || phone.ownerId));
                return (
                  <article key={phone.id} className="rounded-2xl border border-slate-700 bg-zinc-900 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-bold">{phone.brand || ""} {phone.model || phone.phoneModel || t("Simu")}</p>
                        <p className="mt-1 text-xs text-gray-400">{t("Mmiliki")}: {owner?.name || owner?.displayName || phone.userName || "—"}</p>
                      </div>
                      <span className="rounded-full bg-purple-950 px-2 py-1 text-xs text-purple-200">{phone.trackingConsent === "granted" ? t("GPS imeruhusiwa") : t("Imesajiliwa")}</span>
                    </div>
                    <p className="mt-3 text-sm text-gray-300">IMEI: {phone.imei || "—"}</p>
                    <p className="mt-1 text-xs text-gray-500">ID: {phone.id}</p>
                    <p className="mt-1 text-xs text-gray-400">{t("Hali")}: {phone.status || phone.trackingStatus || "registered"}</p>
                    <button
                      type="button"
                      disabled={deletingPhoneId === phone.id || !phone.imei}
                      onClick={() => void deleteRegisteredPhone(phone)}
                      className="mt-4 w-full rounded-xl border border-red-700 bg-red-950/70 px-4 py-3 text-sm font-bold text-red-200 hover:bg-red-900 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {deletingPhoneId === phone.id ? t("Inafuta...") : t("Futa simu hii kwenye mfumo")}
                    </button>
                  </article>
                );
              })}
              {registeredPhones.length === 0 && <p className="rounded-xl bg-zinc-900 p-5 text-sm text-gray-400">{t("Hakuna simu iliyosajiliwa bado.")}</p>}
            </div>
          </div>
        )}

        {tab === "users" && (
          <div className="mt-4">
            {deleteUserMessage && <p role="status" className="mb-3 rounded-xl border border-amber-700 bg-amber-950/40 p-3 text-sm text-amber-200">{deleteUserMessage}</p>}
            <p className="mb-3 text-xs text-gray-400">Futa akaunti za majaribio au za kubuni. Akaunti zenye jina zinahitaji uthibitisho wa email; akaunti zisizo na jina zina uthibitisho wa mara moja. Akaunti ya Admin inalindwa.</p>
            <div className="grid md:grid-cols-2 gap-3">
              {users.map((user) => (
                <div key={user.id} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
                  <p className="font-bold">{user.name || user.displayName || "Hana jina"}</p>
                  <p className="text-sm text-gray-400">{user.email || "-"}</p>
                  <p className="mt-1 text-xs font-bold">
                    {user.emailVerified === true
                      ? <span className="rounded-full bg-emerald-900 px-2 py-1 text-emerald-300">EMAIL VERIFIED • Firebase Auth</span>
                      : user.emailVerified === false
                        ? <span className="rounded-full bg-red-900 px-2 py-1 text-red-300">EMAIL UNVERIFIED • Firebase Auth</span>
                        : <span className="rounded-full bg-amber-900 px-2 py-1 text-amber-300">VERIFICATION STATUS UNAVAILABLE</span>}
                  </p>
                  <p className="text-xs text-gray-500 break-all">UID: {user.id}</p>
                  <p className="text-sm text-gray-400">Phone: {user.phone || "-"}</p>
                  <p className="text-sm text-gray-400">Role: {user.role || (user.email === ADMIN_EMAIL ? "admin" : "user")}</p>
                  <p className="text-sm text-gray-400">Location: {user.lastLocation || user.location || "-"}</p>
                  {user.latitude && user.longitude && <p className="text-xs text-gray-500">Lat/Lng: {user.latitude}, {user.longitude}</p>}
                  <p className="text-xs text-gray-400 mt-1">Plan: {user.plan || "free"} • Malipo: {user.paymentStatus || "pending"}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {user.plan !== "admin_granted" && <button onClick={() => void grantFreePlan(user)} className="bg-green-700 px-3 py-2 rounded-lg text-xs font-bold">{t("Mpa BURE")}</button>}
                    {user.email?.toLowerCase() !== ADMIN_EMAIL.toLowerCase() && (user.email || !(user.name || user.displayName)) && <button disabled={deleteUserBusyId === user.id} onClick={() => void deleteUserAccount(user)} className="bg-red-700 px-3 py-2 rounded-lg text-xs font-bold disabled:opacity-50">{deleteUserBusyId === user.id ? "Inafuta..." : "Futa Akaunti"}</button>}
                  </div>
                </div>
              ))}
              {users.length === 0 && <p className="text-sm text-gray-500">{t("Hakuna watumiaji.")}</p>}
            </div>
          </div>
        )}

        {tab === "shops" && (
          <div className="mt-4">
            <button onClick={blockShop} className="bg-red-600 px-4 py-3 rounded-xl font-bold text-sm">+ Block Shop</button>
            <div className="grid md:grid-cols-2 gap-3 mt-4">
              {shops.map((shop) => (
                <div key={shop.id} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex justify-between items-center">
                  <div>
                    <p className="font-bold">{shop.name || "Duka lisilotajwa"}</p>
                    <p className="text-xs text-gray-400">{shop.blocked ? "Imefungwa" : "Haijafungwa"}</p>
                  </div>
                  <button onClick={() => toggleShop(shop)} className={`px-3 py-2 rounded-xl text-sm font-bold ${shop.blocked ? "bg-green-600" : "bg-red-600"}`}>{shop.blocked ? "Unblock" : "Block"}</button>
                </div>
              ))}
              {shops.length === 0 && <p className="text-sm text-gray-500">{t("Hakuna maduka yaliyofungwa.")}</p>}
            </div>
          </div>
        )}

        {tab === "payments" && (
          <div className="grid md:grid-cols-2 gap-3 mt-4">
            {payments.map((payment) => (
              <article key={payment.id} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
                <p className="font-bold">Malipo: TSh {payment.amount || 5000}</p>
                <p className="text-sm text-gray-400">Mteja: {payment.phone || payment.phoneUsed || payment.userEmail || payment.userId || "-"}</p>
                <p className="text-sm text-gray-400">Namba ya malipo: {PAYMENT_NUMBER} • SIMU YANGU</p>
                <p className="text-sm text-gray-400">Hali: {payment.status || "pending"}</p>
                {payment.status === "pending" && <button onClick={() => void confirmPayment(payment)} className="mt-3 bg-green-700 px-4 py-2 rounded-xl text-sm font-bold">Thibitisha Malipo</button>}
              </article>
            ))}
            {!payments.length && <p className="text-sm text-gray-500">{t("Hakuna malipo bado.")}</p>}
          </div>
        )}

        {/* UKWELI: Tab ya Ulinzi - Msimamizi anaruhusu TU, baada ya hapo Mfumo unafanya kazi AUTO */}
        {tab === "protection" && (
          <div className="mt-4 space-y-3">
            <div className="bg-zinc-900 border border-amber-800 rounded-2xl p-4">
              <h2 className="font-bold">{t("🛡️ Maombi ya Ulinzi wa Email")}</h2>
              <p className="text-sm text-gray-400 mt-1">{t("Mteja anajituma ombi mwenyewe. Wewe unaruhusu tu. Baada ya kukubali, Mfumo unafanya kazi AUTO - wewe unaangalia tu.")}</p>
              <p className="text-sm text-amber-300 mt-2">Pending: {pendingProtection} • Jumla: {protectionRequests.length} • Active: {protectedList.length}</p>
            </div>
            {protectionRequests.length === 0 && <p className="text-sm text-gray-500">{t("Hakuna maombi bado. Mteja akituma ombi, litaonekana hapa.")}</p>}
            {protectionRequests.map((req) => (
              <div key={req.id} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
                <p className="font-bold">{req.userName || req.userEmail || req.userId || "Mteja"}</p>
                <p className="text-sm text-gray-400">Email za kulindwa: {req.emailKulindwa || req.emailsToProtect?.join(", ") || req.email || "-"}</p>
                <p className="text-sm text-gray-400">Namba: {req.nambaKulindwa || "-"} • Dharura: {req.emailDharura || req.emergencyEmail || "-"}</p>
                <p className="text-sm text-gray-400">Status: {req.status || "pending"} • Muda: {formatTime(req.createdAt)}</p>
                {req.status === "pending" && (
                  <div className="flex gap-2 mt-3">
                    <button onClick={() => void approveProtectionRequest(req)} className="bg-green-700 px-4 py-2 rounded-xl text-sm font-bold">{t("✅ Kubali - Washa Auto Protection")}</button>
                    <button onClick={() => void rejectProtectionRequest(req)} className="bg-red-700 px-4 py-2 rounded-xl text-sm font-bold">{t("❌ Kataa")}</button>
                  </div>
                )}
                {req.status === "approved" && <p className="text-sm text-green-400 font-bold mt-2">{t("✅ Imekubaliwa - Sasa Mfumo unafanya kazi AUTO, Msimamizi anaangalia tu")}</p>}
                {req.status === "rejected" && <p className="text-sm text-red-400 font-bold mt-2">{t("❌ Imekataliwa")}</p>}
              </div>
            ))}
          </div>
        )}

        {/* UKWELI: Tab ya Alerts - Msimamizi anaangalia TU. Hakuna fomu ya kutuma. Alerts zinatengenezwa na Mfumo (autoProtection.ts) kwenye Login. */}
        {tab === "alerts" && (
          <div className="mt-4 space-y-3">
            <div className="bg-zinc-900 border border-green-800 rounded-2xl p-4">
              <h2 className="font-bold">{t("🤖 Auto Alerts - Mfumo unafanya kazi")}</h2>
              <p className="text-sm text-gray-400 mt-1">{t("Admin hatumi Alert hapa. Alerts hizi zinatengenezwa na Mfumo wenyewe kila tukio la usalama linapotokea (kifaa kipya / eneo jipya / majaribio mengi) baada ya wewe kukubali ombi la Ulinzi. Wewe unaangalia tu.")}</p>
              <p className="text-sm text-green-400 mt-2">Alerts za Mfumo: {systemAlerts} • Zote: {alerts.length}</p>
            </div>
            {alerts.length === 0 && <p className="text-sm text-gray-500">{t("Hakuna alerts bado. Tukio likitokea kwa user mwenye Ulinzi ACTIVE, Alert ya Mfumo itaonekana hapa LIVE.")}</p>}
            {alerts.map((a) => (
              <div key={a.id} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
                <p className="font-bold text-red-400">{a.title || "Alert"}</p>
                <p className="text-sm text-gray-300 whitespace-pre-wrap mt-1">{a.message || ""}</p>
                <p className="text-xs text-gray-500 mt-2">Imetumwa na: {a.sender || a.source === "system" ? "SimuSalama System" : "Mfumo"} • User: {a.userName || a.userId || "-"} • Kwa Email ya Dharura: {a.toEmail || "-"} • Aina: {a.dangerType || a.type || "-"} • Mahali: {a.location || "-"}</p>
                <p className="text-xs text-gray-500">Muda: {formatTime(a.createdAt)}</p>
              </div>
            ))}
          </div>
        )}

        {tab === "iris" && <AdminIrisChat />}
        {tab === "agent" && <IrisAgent />}
        {tab === "mfumo" && <SimuSalamaCommandCenter />}
          </section>
        </main>
      </div>
    </div>
  );
}

function AttestationLabel({ phone }: { phone: any }) {
  const { t } = useLanguage();
  const hasPwaMetadata = phone.attestationType === "pwa-fingerprint"
    || phone.attestationLevel === "weak"
    || phone.deviceAttestation === "weak - PWA";
  return (
    <p className={`text-xs mt-1 ${hasPwaMetadata ? "text-amber-300" : "text-gray-500"}`}>
      {hasPwaMetadata
        ? "Attestation: PWA - Weak (Needs Native App for Strong)"
        : "Attestation: Not recorded (legacy device)"}
    </p>
  );
}

function PhoneLocationTimeline({ phoneId, imei }: { phoneId: string; imei?: string }) {
  const { t } = useLanguage();
  const [expanded, setExpanded] = useState(false);
  const [points, setPoints] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [loadingHistory, setLoadingHistory] = useState(false);

  useEffect(() => {
    if (!expanded || !phoneId) return;
    setLoadingHistory(true);
    setError("");
    // Equality-only query avoids a composite index; sort the bounded result locally.
    // Subscribe only when the admin opens this history panel.
    const historyQuery = query(collection(db, "locationHistory"), where("phoneId", "==", phoneId));
    return onSnapshot(historyQuery, (snapshot) => {
      const rows: Array<{ id: string; createdAt?: unknown; capturedAt?: unknown }> =
        snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
      rows.sort((a, b) => createdAtMillis(b.createdAt || b.capturedAt) - createdAtMillis(a.createdAt || a.capturedAt));
      setPoints(rows.slice(0, 20));
      setError("");
      setLoadingHistory(false);
    }, (snapshotError) => {
      console.error(`Could not load location history for ${imei || phoneId}`, snapshotError);
      setError(t("Historia ya location haikuweza kupakiwa. Jaribu tena."));
      setLoadingHistory(false);
    });
  }, [expanded, phoneId, imei]);

  const ageText = (value: any) => {
    if (!value) return t("Haijulikani");
    const date = value.toDate ? value.toDate() : new Date(value);
    if (Number.isNaN(date.getTime())) return t("Haijulikani");
    const ageMinutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60_000));
    if (ageMinutes < 60) return `${ageMinutes} ${t("dakika")}`;
    const hours = Math.floor(ageMinutes / 60);
    if (hours < 24) return `${hours} ${t("saa")}`;
    return `${Math.floor(hours / 24)} siku`;
  };
  const latest = points[0];
  const latestDate = latest ? (latest.capturedAt || latest.createdAt) : null;
  const latestDateValue = latestDate ? (latestDate.toDate ? latestDate.toDate() : new Date(latestDate)) : null;
  const ageMinutes = latestDateValue && !Number.isNaN(latestDateValue.getTime())
    ? (Date.now() - latestDateValue.getTime()) / 60_000
    : Infinity;

  return (
    <div className="simu-admin-history">
      <button type="button" className="simu-admin-history-toggle" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
        <span>{t("Location history")}</span><span>{expanded ? t("Ficha −") : t("Angalia historia +")}</span>
      </button>
      {expanded && (
        <div className="simu-admin-history-body">
          {loadingHistory && <SimuSalamaLoader />}
          {error && <p className="text-xs text-amber-300">{error}</p>}
          {!loadingHistory && !error && latest && (
            <p className={`text-xs font-bold ${ageMinutes > 24 * 60 ? "text-red-400" : ageMinutes > 60 ? "text-amber-400" : "text-green-400"}`}>
              {ageMinutes > 24 * 60
                ? `Last seen ${ageText(latestDate)} zilizopita • Hali ya kifaa haijathibitishwa`
                : ageMinutes > 60
                  ? `Offline • Last seen ${ageText(latestDate)} zilizopita`
                  : t("● Location ya karibuni")}
            </p>
          )}
          {!loadingHistory && !error && points.length === 0 && <p className="text-xs text-slate-400">{t("Hakuna location history.")}</p>}
          {points.map((point) => (
            <div key={point.id} className="simu-admin-history-point">
              <strong>{formatHistoryTime(point.capturedAt || point.createdAt)}</strong>
              <span>{point.locationText || "Location text haipo"}</span>
              {point.latitude !== null && point.latitude !== undefined && point.longitude !== null && point.longitude !== undefined && (
                <a href={`https://www.google.com/maps/search/?api=1&query=${point.latitude},${point.longitude}`} target="_blank" rel="noreferrer">{t("Fungua Google Maps")}</a>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function formatHistoryTime(value: any) {
  if (!value) return "Muda haujulikani";
  const date = value.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? "Muda haujulikani" : date.toLocaleString("sw-TZ");
}
