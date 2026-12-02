export function StatusLight({ online, label }: { online: boolean | null; label?: string }) {
  const state = online === null ? "" : online ? "on" : "off";
  const text = label ?? (online === null ? "Checking" : online ? "Online" : "Offline");
  return <span className={`light ${state}`}>{text}</span>;
}
