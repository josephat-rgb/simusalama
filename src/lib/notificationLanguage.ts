export type NotificationLanguage = "English" | "Kiswahili";

const exactTranslations: Record<string, string> = {
  "Malipo yamethibitishwa": "Payment confirmed",
  "Uthibitisho wa malipo umetumwa": "Payment confirmation submitted",
  "Uthibitisho wa malipo umetumwa": "Payment confirmation submitted",
  "Ombi la ufikiaji wa bure limepokelewa": "Free-access request received",
  "Ombi limepokelewa. Mfumo unahakiki malipo yako - utapata taarifa mara ukihakikiwa.": "Your request has been received. The system is verifying your payment; you will be notified once it is confirmed.",
  "Ombi limepokelewa. Iris italikagua na kutoa ruhusa likitimiza masharti.": "Your request has been received. Iris will review it and grant access if it meets the requirements.",
  "Mpango wa PAID umefunguliwa kwenye akaunti yako.": "Your PAID plan has been activated on your account.",
  "Tumepokea taarifa yako ya malipo. Timu itahakiki malipo na kukujulisha yakithibitishwa.": "We have received your payment details. The team will verify the payment and notify you when it is confirmed.",
  "Tumepokea ombi lako la ufikiaji wa tracking bila malipo. Mfumo utalikagua na kukujulisha uamuzi utakapofanyika.": "We have received your request for free tracking access. The system will review it and notify you when a decision is made.",
  "Ruhusa ya bure imeidhinishwa": "Free access approved",
  "Msimamizi amekupa ufikiaji wa huduma za mpango wa juu.": "The administrator has granted you access to premium plan services.",
  "Ombi la Ulinzi wa Email limekubaliwa": "Email Protection request approved",
  "Ombi la Ulinzi wa Email limekataliwa": "Email Protection request rejected",
  "Ombi la Ulinzi limeidhinishwa": "Protection request approved",
  "Ruhusa ya ufuatiliaji imeidhinishwa": "Tracking permission approved",
  "Tracking imeidhinishwa": "Tracking approved",
  "Simu imepatikana": "Phone found",
  "Msimamizi amekuwekea hali ya simu kuwa imepatikana.": "The administrator has marked your phone as found.",
  "Msimamizi amekuzuia simu hii kwenye mfumo.": "The administrator has blocked this phone in the system.",
  "Usajili wa simu umeidhinishwa na Iris": "Phone registration approved by Iris",
  "Ruhusa ya kifaa imeidhinishwa": "Device permission approved",
  "Simu Yako Imepatikana!": "Your phone has been found!",
  "Simu imepatikana": "Phone found",
  "Simu imezuiwa": "Phone blocked",
  "Tangazo kutoka SimuSalama": "Announcement from SimuSalama",
  "Protected Contact Mpya Imeongezwa": "New Protected Contact added",
  "Majaribio mengi ya kuingia yaliyoshindikana": "Multiple failed sign-in attempts detected",
  "Hakuna arifa bado": "No notifications yet",
  "Taarifa Mpya Kuhusu Simu Zako": "New information about your phones",
  "Ukiripoti simu na timu ya SimuSalama ikichukua hatua, arifa zitakuja hapa.": "When you report a phone and the SimuSalama team takes action, notifications will appear here.",
  "Email imetumwa kwa mwenye simu.": "An email has been sent to the phone owner.",
  "Email haikuweza kutumwa; arifa ya ndani imehifadhiwa.": "The email could not be sent; the in-app notification has been saved.",
  "Email inasubiri matokeo ya kutumwa.": "Email delivery is pending.",
  "Hakuna email ya mmiliki iliyosajiliwa.": "No owner email is registered.",
  "Fuatilia Simu": "Track phone",
};

function translateMessage(message: string): string {
  if (exactTranslations[message]) return exactTranslations[message];
  if (message.startsWith("Msimamizi amekubali ombi lako. Ulinzi wa email ")) {
    const rest = message.replace("Msimamizi amekubali ombi lako. Ulinzi wa email ", "");
    return "The administrator approved your request. Email protection for " + rest
      .replace(" sasa umewashwa na Mfumo utakutumia Alert otomatiki tukio likitokea.", " is now active. The system will send you an automatic alert when an event occurs.");
  }
  if (message.startsWith("Ombi lako la kulinda email ")) {
    return message.replace("Ombi lako la kulinda email ", "Your request to protect email ")
      .replace(" limekataliwa na Msimamizi.", " was rejected by the administrator.");
  }
  if (message.startsWith("Simu yako imepatikana ")) {
    return message.replace("Simu yako imepatikana ", "Your phone has been found at ")
      .replace(". Mpigie aliyeikuta: ", ". Contact the finder: ");
  }
  if (message.startsWith("SimuSalama imegundua majaribio matatu")) {
    return "SimuSalama detected three or more failed sign-in attempts using your protected email within a short period. If this was not you, change your password through the official service and enable two-step verification.";
  }
  if (message.startsWith("SimuSalama Security Center imeidhinisha ruhusa ya ufuatiliaji")) {
    return "SimuSalama Security Center approved tracking permission after verifying the owner, device, and payment or access grant. GPS updates are sent only when the device is online and location permission is enabled.";
  }
  if (message.startsWith("Mfumo wa SimuSalama umeidhinisha usajili wa kifaa.")) {
    return "SimuSalama has approved your device registration. Live location/tracking permission is separate from registration and must be requested separately.";
  }
  if (message.startsWith("Umeongeza ") && message.includes(" kama Protected Contact.")) {
    return message.replace("Umeongeza ", "You added ")
      .replace(" kama Protected Contact. Contact imehifadhiwa kwa ajili ya ulinzi. Ufuatiliaji wa provider au telecom na utumaji wa SMS/email vitahitaji integration rasmi inayopatikana na kuidhinishwa.", " as a Protected Contact. The contact has been saved for protection. Provider or telecom monitoring and SMS/email delivery require an available, authorized integration.");
  }
  return message;
}

export function localizeNotification<T extends { title?: string; message?: string; desc?: string }>(
  notification: T,
  language: NotificationLanguage,
): T {
  if (language !== "English") return notification;
  return {
    ...notification,
    title: notification.title ? exactTranslations[notification.title] || notification.title : notification.title,
    message: notification.message ? translateMessage(notification.message) : notification.message,
    desc: notification.desc ? translateMessage(notification.desc) : notification.desc,
  };
}
