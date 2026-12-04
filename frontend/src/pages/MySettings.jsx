import { PageHeader } from "../components/ui";
import PhoneNotifications from "../components/PhoneNotifications";

// Member settings: where phone notifications are turned on or off at any time.
export default function MySettings() {
  return (
    <div>
      <PageHeader title="Settings" subtitle="Choose how SMARTCOOP reaches you" />
      <h3 className="mb-3 font-semibold text-[#2F3437]">Phone notifications</h3>
      <PhoneNotifications />
    </div>
  );
}
