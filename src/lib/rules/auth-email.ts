/** E-mail « définir votre mot de passe » : même message pour une invitation et pour un mot de passe oublié. */

export type AccessEmailInput = { name: string; url: string; invited: boolean };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Une invitation est reconnue au paramètre `invited=1` de l'adresse de retour (voir inviteMemberAction). */
export function isInvitation(resetUrl: string): boolean {
  try {
    const callback = new URL(resetUrl).searchParams.get("callbackURL");
    return callback !== null && new URL(callback, "https://x.invalid").searchParams.get("invited") === "1";
  } catch {
    return false;
  }
}

export function buildAccessEmail({ name, url, invited }: AccessEmailInput) {
  const first = name.split(" ")[0] || name;
  const subject = invited ? "Votre accès à l’espace équipe Mybasketzone" : "Mybasketzone · nouveau mot de passe";
  const intro = invited
    ? "Un accès à l’espace équipe Mybasketzone vient d’être créé pour vous. Choisissez votre mot de passe pour vous connecter."
    : "Vous avez demandé un nouveau mot de passe pour l’espace équipe Mybasketzone.";
  const text = [
    `Bonjour ${first},`,
    "",
    intro,
    "",
    url,
    "",
    `Ce lien est valable 24 heures et ne sert qu’une fois.${invited ? " S’il a expiré, demandez à l’administrateur de renvoyer l’invitation." : " Si vous n’êtes pas à l’origine de cette demande, ignorez ce message : votre mot de passe ne change pas."}`,
  ].join("\n");
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#F2EFE8;font-family:Inter,Arial,sans-serif;color:#111111">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;width:100%;background:#FFFFFF;border:1px solid #E2DDD2;border-radius:16px"><tr><td style="padding:28px">
<div style="font-size:12px;letter-spacing:.2em;text-transform:uppercase;color:#6B675F">My · Basket · Zone</div>
<h1 style="font-size:22px;margin:8px 0 14px">Bonjour ${esc(first)},</h1>
<p style="font-size:15px;line-height:1.55;margin:0 0 20px">${esc(intro)}</p>
<p style="margin:0 0 20px"><a href="${esc(url)}" style="display:inline-block;background:#111111;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:15px;padding:14px 22px;border-radius:12px">Choisir mon mot de passe</a></p>
<p style="font-size:12px;line-height:1.5;color:#6B675F;margin:0">Ce lien est valable 24 heures et ne sert qu’une fois. ${invited ? "S’il a expiré, demandez à l’administrateur de renvoyer l’invitation." : "Si vous n’êtes pas à l’origine de cette demande, ignorez ce message : votre mot de passe ne change pas."}</p>
</td></tr></table></td></tr></table></body></html>`;
  return { subject, text, html };
}
