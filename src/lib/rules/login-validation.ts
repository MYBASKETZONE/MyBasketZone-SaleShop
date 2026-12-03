const MAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Messages de champ de la maquette (desktop/Connexion, mobile/Acces). Chaîne vide = champ valide. */
export function validateLogin(mail: string, password: string): { mail: string; password: string } {
  const trimmed = mail.trim();
  return {
    mail: !trimmed ? "Saisissez votre e-mail." : !MAIL_OK.test(trimmed) ? "Cet e-mail n’est pas valide." : "",
    password: !password ? "Saisissez votre mot de passe." : "",
  };
}
