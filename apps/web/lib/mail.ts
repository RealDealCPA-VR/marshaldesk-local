import "server-only"

// Email goes through the shared module: Resend when RESEND_API_KEY is set, otherwise SMTP.
export { codeEmail, escapeHtml, layout, sendMail } from "@marshaldesk/shared/mail"
