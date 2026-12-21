export default function SimuSalamaLoader() {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: "60vh" }}>
      <div style={{ position: "relative", width: 120, height: 120, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ position: "absolute", width: 120, height: 120, animation: "simusalama-loader-spin 3s linear infinite" }}>
          {[0, 60, 120, 180, 240, 300].map((deg, i) => (
            <span key={i} style={{ position: "absolute", left: "50%", top: "50%", width: 10, height: 10, borderRadius: "50%", background: i % 2 === 0 ? "#16a34a" : "#7c3aed", transform: `rotate(${deg}deg) translateY(-55px)` }} />
          ))}
        </div>
        <div style={{ width: 72, height: 72, borderRadius: "50%", background: "white", boxShadow: "0 0 30px rgba(124,58,237,0.3)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 36, animation: "simusalama-loader-breathe 1.8s ease-in-out infinite" }}>🛡️</div>
      </div>
      <style>{`@keyframes simusalama-loader-spin{to{transform:rotate(360deg)}} @keyframes simusalama-loader-breathe{0%,100%{transform:scale(1)}50%{transform:scale(1.1)}}`}</style>
    </div>
  );
}