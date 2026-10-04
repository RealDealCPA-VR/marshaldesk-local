// Fixed UI copy for the widget. The handoff notice is ours, never a sentence the model writes.
const COPY = {
  en: {
    handoff: "I'm connecting you with the team. Someone will reply here as soon as they can.",
    waiting: "Waiting for the team. You can keep writing here.",
    closed: "This conversation was closed. Send a message to start a new one.",
    handedBack: "You're chatting with the agent again.",
    placeholder: "Write a message…",
    talkToPerson: "Talk to a person",
    typing: "typing",
    send: "Send",
    error: "Message not sent. Try again.",
    team: "Team",
  },
  de: {
    handoff: "Ich verbinde Sie mit dem Team. Jemand antwortet hier, sobald es möglich ist.",
    waiting: "Das Team wurde benachrichtigt. Sie können hier weiterschreiben.",
    closed:
      "Diese Unterhaltung wurde beendet. Schreiben Sie eine Nachricht, um eine neue zu beginnen.",
    handedBack: "Sie chatten wieder mit dem Agenten.",
    placeholder: "Nachricht schreiben…",
    talkToPerson: "Mit einer Person sprechen",
    typing: "schreibt",
    send: "Senden",
    error: "Nachricht nicht gesendet. Bitte erneut versuchen.",
    team: "Team",
  },
  es: {
    handoff: "Te estoy conectando con el equipo. Alguien responderá aquí lo antes posible.",
    waiting: "Esperando al equipo. Puedes seguir escribiendo aquí.",
    closed: "Esta conversación se cerró. Envía un mensaje para empezar una nueva.",
    handedBack: "Vuelves a hablar con el agente.",
    placeholder: "Escribe un mensaje…",
    talkToPerson: "Hablar con una persona",
    typing: "escribiendo",
    send: "Enviar",
    error: "Mensaje no enviado. Inténtalo de nuevo.",
    team: "Equipo",
  },
  fr: {
    handoff:
      "Je vous mets en relation avec l'équipe. Quelqu'un vous répondra ici dès que possible.",
    waiting: "En attente de l'équipe. Vous pouvez continuer à écrire ici.",
    closed: "Cette conversation est terminée. Envoyez un message pour en commencer une nouvelle.",
    handedBack: "Vous discutez à nouveau avec l'agent.",
    placeholder: "Écrivez un message…",
    talkToPerson: "Parler à une personne",
    typing: "écrit",
    send: "Envoyer",
    error: "Message non envoyé. Réessayez.",
    team: "Équipe",
  },
} as const

export type WidgetCopy = { [K in keyof (typeof COPY)["en"]]: string }

export function widgetCopy(language?: string | null): WidgetCopy {
  const lang = (language ?? "en").slice(0, 2).toLowerCase() as keyof typeof COPY
  return COPY[lang] ?? COPY.en
}

/** Text color that stays readable on the workspace color. */
export function readableOn(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!m) return "#ffffff"
  const n = parseInt(m[1]!, 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return luminance > 0.45 ? "#0a0a0a" : "#ffffff"
}
