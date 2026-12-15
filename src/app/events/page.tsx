import { redirect } from "next/navigation";

/** The email sampler used to live at /events; keep old links working. */
export default function EventsPage() {
  redirect("/");
}
