// src/components/ConnectGmail.tsx
import { useEffect } from "react";

const GOOGLE_CLIENT_ID = "500664965598-cu0gkob3a6f152bcprskfcppbv0ssomd.apps.googleusercontent.com";

declare global {
  interface Window {
    google?: any;
  }
}

export default function ConnectGmail() {
  useEffect(() => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    document.body.appendChild(script);
    return () => { document.body.removeChild(script); };
  }, []);

  const handleConnect = () => {
    if (!window.google) {
      alert("Google bado inapakia, jaribu tena sekunde chache");
      return;
    }
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: "https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/userinfo.email",
      callback: (response: any) => {
        if (response.access_token) {
          localStorage.setItem("gmail_token", response.access_token);
          alert("Gmail imeunganishwa! ✅");
        } else {
          alert("Imeshindikana kuunganisha Gmail");
        }
      },
    });
    client.requestAccessToken();
  };

  return (
    <button
      onClick={handleConnect}
      style={{ background: "#DB4437", color: "white", padding: "10px 16px", borderRadius: "8px", border: "none", fontWeight: "bold" }}
    >
      Unganisha Gmail
    </button>
  );
}
