import { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { Bell, BellOff } from "lucide-react";
import api, { apiError } from "../lib/api";
import { Button, Card } from "./ui";

// Panel comment: notifications should reach the member's phone. Free browser
// push: the member allows it once and every SMARTCOOP notification pops up on
// the phone, even with the app closed.

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

// The server's public key arrives base64url-encoded; subscribe() wants raw bytes.
function keyBytes(base64url) {
  const b64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

// hideWhenOn: the dashboard only nudges until it's on; Settings always shows the switch.
export default function PhoneNotifications({ hideWhenOn = false }) {
  // checking | unsupported | blocked | off | on
  const [state, setState] = useState(supported() ? "checking" : "unsupported");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supported()) return;
    // register() (not .ready) so a worker that fails to install shows "unsupported" instead of nothing.
    navigator.serviceWorker
      .register("/sw.js")
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => setState(sub ? "on" : Notification.permission === "denied" ? "blocked" : "off"))
      .catch(() => setState("unsupported"));
  }, []);

  async function turnOn() {
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "blocked" : "off");
        return;
      }
      const { data } = await api.get("/push/public-key");
      if (!data.publicKey) throw new Error("Phone notifications are not set up on the server yet.");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(data.publicKey) });
      await api.post("/push/subscribe", sub.toJSON());
      setState("on");
      toast.success("Phone notifications are on");
    } catch (err) {
      toast.error(err.response ? apiError(err) : err.message);
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    try {
      const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      if (sub) {
        await api.post("/push/unsubscribe", { endpoint: sub.endpoint });
        await sub.unsubscribe();
      }
      setState("off");
      toast.success("Phone notifications are off");
    } catch (err) {
      toast.error(err.response ? apiError(err) : err.message);
    } finally {
      setBusy(false);
    }
  }

  if (state === "checking" || (hideWhenOn && state === "on")) return null;

  const text = {
    on: "Phone notifications are on. You'll get a pop-up for deliveries, loans and announcements. You can turn them off here anytime.",
    off: "Get a pop-up on this phone for every delivery, loan decision and announcement, even when SMARTCOOP is closed.",
    blocked: "Notifications are blocked for SMARTCOOP. Allow them in your browser's site settings, then reload this page.",
    unsupported: "This browser can't show phone notifications. On iPhone, tap Share → Add to Home Screen, then open SMARTCOOP from the home screen.",
  }[state];

  return (
    <Card className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        {state === "on" ? (
          <Bell size={20} className="mt-0.5 shrink-0 text-[#346538]" aria-hidden="true" />
        ) : (
          <BellOff size={20} className="mt-0.5 shrink-0 text-[#787774]" aria-hidden="true" />
        )}
        <p className="text-sm text-[#2F3437]">{text}</p>
      </div>
      {state === "off" && (
        <Button onClick={turnOn} disabled={busy} className="shrink-0">
          <Bell size={16} />
          {busy ? "Turning on…" : "Turn on phone notifications"}
        </Button>
      )}
      {state === "on" && (
        <Button variant="secondary" onClick={turnOff} disabled={busy} className="shrink-0">
          {busy ? "Turning off…" : "Turn off"}
        </Button>
      )}
    </Card>
  );
}
