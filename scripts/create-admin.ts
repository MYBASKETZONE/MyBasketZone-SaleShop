/**
 * Crée le PREMIER compte Administrateur (l'inscription publique est coupée).
 *
 *   ADMIN_EMAIL=… ADMIN_NAME="…" ADMIN_PASSWORD=… npm run admin:create
 *
 * Refuse de continuer si l'adresse existe déjà. Les comptes suivants se créent
 * depuis le back-office (plugin admin de Better Auth).
 */
import { auth } from "@/lib/auth";

function readInput(): { email: string; name: string; password: string } {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const name = process.env.ADMIN_NAME?.trim();
  const password = process.env.ADMIN_PASSWORD;

  if (!email || !name || !password) {
    console.error("Variables requises : ADMIN_EMAIL, ADMIN_NAME, ADMIN_PASSWORD.");
    process.exit(1);
  }
  if (password.length < 10) {
    console.error("Le mot de passe doit faire au moins 10 caractères.");
    process.exit(1);
  }
  return { email, name, password };
}

async function main() {
  const { email, name, password } = readInput();
  const ctx = await auth.$context;

  if (await ctx.internalAdapter.findUserByEmail(email)) {
    console.error(`Un compte existe déjà pour ${email}.`);
    process.exit(1);
  }

  const user = await ctx.internalAdapter.createUser(
    { email, name, role: "admin", emailVerified: true },
    { method: "admin" },
  );
  await ctx.internalAdapter.linkAccount({
    userId: user.id,
    providerId: "credential",
    accountId: user.id,
    password: await ctx.password.hash(password),
  });

  console.log(`Administrateur créé : ${email} (id ${user.id}).`);
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
