"use client";
import { FormEvent, useState } from "react";

type Errors = Partial<Record<"name" | "email" | "subject" | "message", string>>;
export default function ContactPage() {
  const [errors, setErrors] = useState<Errors>({});
  const [status, setStatus] = useState("");
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const data = new FormData(event.currentTarget); const next: Errors = {};
    const name = String(data.get("name") ?? "").trim(); const email = String(data.get("email") ?? "").trim(); const subject = String(data.get("subject") ?? ""); const message = String(data.get("message") ?? "").trim();
    if (!name) next.name = "Enter your name.";
    if (!email) next.email = "Enter your email address."; else if (!/^\S+@\S+\.\S+$/.test(email)) next.email = "Enter a valid email address.";
    if (!subject) next.subject = "Choose a topic.";
    if (message.length < 10) next.message = "Enter a message of at least 10 characters.";
    setErrors(next);
    if (Object.keys(next).length) { setStatus("Please correct the highlighted fields."); document.getElementById("form-status")?.focus(); return; }
    setStatus("Thanks — this demo form is valid. Message delivery will be added in a future release.");
  };
  const describedBy = (field: keyof Errors) => errors[field] ? `${field}-hint ${field}-error` : `${field}-hint`;
  return <div className="shell page-wrap contact-grid"><div><p className="eyebrow">Get in touch</p><h1>Say hello.</h1><p className="contact-lead">Questions about fit, an order, or what we’re working on? Send a note. We read every one.</p><div className="contact-meta"><div><span>Email</span><a href="mailto:hello@threadform.example">hello@threadform.example</a></div><div><span>Response time</span><p>Within 1–2 business days</p></div></div></div><form className="contact-form" noValidate onSubmit={submit}><p id="form-status" className={Object.keys(errors).length ? "form-status error" : "form-status"} role="status" tabIndex={-1}>{status}</p><label htmlFor="name">Name</label><input id="name" name="name" autoComplete="name" required aria-invalid={Boolean(errors.name)} aria-describedby={describedBy("name")} /><span id="name-hint" className="field-hint">How we should address you.</span>{errors.name && <span id="name-error" className="field-error">{errors.name}</span>}<label htmlFor="email">Email</label><input id="email" type="email" name="email" autoComplete="email" required aria-invalid={Boolean(errors.email)} aria-describedby={describedBy("email")} /><span id="email-hint" className="field-hint">We’ll only use this to reply.</span>{errors.email && <span id="email-error" className="field-error">{errors.email}</span>}<label htmlFor="subject">Subject</label><select id="subject" name="subject" defaultValue="" required aria-invalid={Boolean(errors.subject)} aria-describedby={describedBy("subject")}><option value="" disabled>Choose a topic</option><option>Product question</option><option>Order support</option><option>Press / collaboration</option><option>Something else</option></select><span id="subject-hint" className="field-hint">Choose the closest topic.</span>{errors.subject && <span id="subject-error" className="field-error">{errors.subject}</span>}<label htmlFor="message">Message</label><textarea id="message" name="message" rows={6} minLength={10} required aria-invalid={Boolean(errors.message)} aria-describedby={describedBy("message")} /><span id="message-hint" className="field-hint">At least 10 characters.</span>{errors.message && <span id="message-error" className="field-error">{errors.message}</span>}<button type="submit" className="button button-dark">Validate message</button><p className="form-note">Demo form — no message will be sent in this release.</p></form></div>;
}
