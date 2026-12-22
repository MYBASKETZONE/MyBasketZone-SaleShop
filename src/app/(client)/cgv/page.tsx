import type { Metadata } from "next";
import Link from "next/link";

import { getShopInfo } from "@/db/queries/shop";
import { formatNational } from "@/lib/rules/phone";
import { whatsappLink } from "@/lib/rules/whatsapp";

import { Star } from "../_components/logo";

export const metadata: Metadata = {
  title: "Conditions générales de vente",
  description: "Réservation, paiement, livraison, précommande, échange et données personnelles chez Mybasketzone.",
};

/**
 * CGV PROVISOIRES. Les points marqués « à valider » sont des PROPOSITIONS (annulation, échange, remboursement,
 * conservation des données) : le cahier des charges les laisse ouverts (decisions.md, points ouverts).
 * Retirer le bandeau et les étiquettes une fois le texte validé et les mentions légales complétées.
 */
const DRAFT = true;

function Pending() {
  return DRAFT ? (
    <span className="f-lab" style={{ fontSize: 8.5, letterSpacing: ".14em", padding: "3px 8px", borderRadius: 999, background: "var(--st-wait-bg)", color: "var(--st-wait-fg)", marginLeft: 8, whiteSpace: "nowrap" }}>à valider</span>
  ) : null;
}

function Section({ id, title, pending, children }: { id: string; title: string; pending?: boolean; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-t`} style={{ background: "var(--surface)", borderRadius: 24, padding: "20px 18px 22px", display: "flex", flexDirection: "column", gap: 10, scrollMarginTop: 90 }}>
      <h2 id={`${id}-t`} className="f-disp" style={{ fontSize: 19, lineHeight: 1.25 }}>
        {title}
        {pending && <Pending />}
      </h2>
      <div style={{ display: "flex", flexDirection: "column", gap: 10, lineHeight: 1.6, fontSize: 15 }}>{children}</div>
    </section>
  );
}

const list: React.CSSProperties = { listStyle: "disc", paddingLeft: 20, display: "flex", flexDirection: "column", gap: 6 };

export default async function TermsPage() {
  const shop = await getShopInfo();
  const hours = shop.reservationHours;
  const wa = whatsappLink(shop.whatsappE164, "Bonjour, j’ai une question sur vos conditions de vente");
  const phone = shop.whatsappE164 ? `+229 ${formatNational(shop.whatsappE164.replace(/^\+229/, ""))}` : null;

  return (
    <div className="wrap" style={{ paddingTop: 16, paddingBottom: 48, maxWidth: 760, display: "flex", flexDirection: "column", gap: 14 }}>
      <header style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <span className="f-lab" style={{ fontSize: 9.5, display: "flex", gap: 8, alignItems: "center" }}>
          <Star size={9} color="#000" />Mybasketzone
        </span>
        <h1 className="f-disp page-title">Conditions de vente</h1>
        <p style={{ color: "var(--text-2)" }}>Réservation en ligne, paiement et livraison convenus avec l’équipe sur WhatsApp.</p>
      </header>

      {DRAFT && (
        <p role="note" style={{ padding: "14px 16px", borderRadius: 18, background: "var(--st-wait-bg)", color: "var(--st-wait-fg)", font: "600 14px var(--font-body)", lineHeight: 1.45 }}>
          Version provisoire, en cours de validation. Les passages marqués « à valider » peuvent encore changer.
        </p>
      )}

      <Section id="objet" title="1. Objet">
        <p>Mybasketzone vend des sneakers au Bénin. Ce site permet de consulter le catalogue, de réserver des paires et de suivre sa commande. Aucun paiement n’est effectué sur le site.</p>
        <p>Aucun compte n’est nécessaire : votre numéro WhatsApp vous identifie.</p>
      </Section>

      <Section id="reservation" title="2. Commande et réservation">
        <ul style={list}>
          <li>Une commande contient <strong>3 paires au maximum</strong>.</li>
          <li>À la validation, vos paires sont <strong>réservées {hours} h</strong>. WhatsApp s’ouvre avec la référence de votre commande : envoyez le message depuis le numéro saisi.</li>
          <li>L’équipe répond de <strong>8 h à 23 h, 7 jours sur 7</strong>. Le délai de réservation court aussi en dehors de ces heures.</li>
          <li>Sans paiement validé à l’échéance, la réservation est interrompue et les paires sont remises en vente.</li>
          <li>L’équipe peut libérer une paire réservée, par exemple si aucun message n’est arrivé pendant les heures de service.</li>
          <li>Des limites protègent le stock : nombre de paires réservées par numéro et de commandes par appareil. Un numéro qui réserve sans jamais payer peut être bloqué.</li>
        </ul>
      </Section>

      <Section id="prix" title="3. Prix et paiement">
        <ul style={list}>
          <li>Les prix sont en francs CFA (FCFA). Le montant qui fait foi est celui de <strong>votre page de suivi</strong>.</li>
          <li>Les moyens de paiement vous sont communiqués par l’équipe sur WhatsApp. Ne payez qu’après avoir reçu ces informations du numéro officiel de la boutique{phone ? ` (${phone})` : ""}.</li>
          <li>La vente est conclue lorsque l’équipe valide votre paiement.</li>
        </ul>
      </Section>

      <Section id="promo" title="4. Codes promo">
        <ul style={list}>
          <li>Un seul code par commande, appliqué à <strong>une seule paire</strong>, que vous choisissez au panier. La remise ne dépasse jamais le prix de cette paire.</li>
          <li>Chaque code a des dates de validité, un nombre d’utilisations et parfois des produits précis. Sauf mention contraire, il sert une fois par numéro WhatsApp.</li>
          <li>L’utilisation est réservée avec la commande et rendue si la réservation est interrompue.</li>
          <li>Un code ne se cumule pas avec un prix de précommande, sauf autorisation expresse.</li>
        </ul>
      </Section>

      <Section id="livraison" title="5. Livraison">
        <ul style={list}>
          <li>Le lieu, le délai et le prix de la livraison se conviennent avec l’équipe sur WhatsApp.</li>
          <li>La livraison est assurée par une agence externe ; ses frais sont à votre charge et se règlent directement avec elle.</li>
          <li>À la réception, vous pouvez confirmer depuis votre page de suivi.</li>
        </ul>
      </Section>

      <Section id="precommande" title="6. Précommandes">
        <ul style={list}>
          <li>Une précommande porte sur une paire qui n’est <strong>pas encore en boutique</strong>, proposée à un prix spécial pendant une campagne, dans la limite des quantités par pointure.</li>
          <li>La réservation suit les mêmes règles ({hours} h), sans jamais dépasser 12 h après la fin de la campagne.</li>
          <li>Les paires payées sont commandées au fournisseur <strong>après la fin de la campagne</strong>. Le délai d’arrivage vous est indiqué à titre estimatif.</li>
          <li>Un éventuel échange à l’arrivage se règle au cas par cas avec l’équipe sur WhatsApp.</li>
          <li>Si la quantité reçue est insuffisante, les commandes payées les plus anciennes sont servies en premier ; les autres clients sont contactés pour un échange ou un remboursement.</li>
          <li>Une précommande et des paires en stock se commandent séparément.</li>
        </ul>
      </Section>

      <Section id="annulation" title="7. Annulation, échange et remboursement" pending>
        <ul style={list}>
          <li><strong>Avant paiement :</strong> vous pouvez renoncer sans frais ; la réservation expire d’elle-même.</li>
          <li><strong>Après paiement, avant la remise au livreur :</strong> vous pouvez demander l’annulation et le remboursement intégral du prix payé.<Pending /></li>
          <li><strong>Échange de pointure ou de modèle :</strong> à demander sur WhatsApp dans les 48 h suivant la réception, pour une paire non portée, complète et dans sa boîte d’origine, selon le stock. L’écart de prix éventuel est réglé ou remboursé.<Pending /></li>
          <li><strong>Précommande :</strong> annulation avec remboursement intégral tant que la paire n’est pas commandée au fournisseur ; ensuite, seul un échange peut être proposé, sauf si la paire ne peut pas être fournie.<Pending /></li>
          <li><strong>Paire non conforme ou défectueuse :</strong> signalez-la avec des photos dans les 48 h ; échange ou remboursement, frais de retour à la charge de la boutique.<Pending /></li>
          <li><strong>Remboursements :</strong> effectués sous 7 jours, par le même moyen que le paiement quand c’est possible. Les frais de livraison payés à l’agence ne sont pas remboursés par la boutique.<Pending /></li>
        </ul>
      </Section>

      <Section id="avis" title="8. Avis clients">
        <p>Seul un client dont la commande est livrée peut laisser un avis. Il est publié avec le prénom, l’initiale du nom, la date et la pointure. Vous pouvez le modifier avec le même lien de suivi pendant 60 jours. Un avis peut être retiré s’il contient une insulte, un propos hors sujet ou une donnée personnelle ; un avis négatif authentique n’est pas masqué.</p>
      </Section>

      <Section id="donnees" title="9. Données personnelles" pending>
        <ul style={list}>
          <li>Données demandées : prénom, nom et numéro WhatsApp, pour traiter votre commande et vous contacter à son sujet.</li>
          <li>Le site utilise des cookies strictement nécessaires (panier et appareil, contre les abus). L’adresse IP n’est conservée que sous forme d’empreinte.</li>
          <li>Vos données ne sont ni vendues ni utilisées pour de la publicité. Elles sont hébergées chez des prestataires techniques, pour certains hors du Bénin.</li>
          <li>Conservation : le temps nécessaire au suivi des commandes et à la comptabilité.<Pending /></li>
          <li>Vous pouvez demander l’accès, la correction ou la suppression de vos données sur WhatsApp. Les écritures comptables obligatoires sont conservées.<Pending /></li>
        </ul>
      </Section>

      <Section id="contact" title="10. Contact et mentions légales">
        <p>Éditeur, hébergement et identité légale : voir les <Link href="/mentions-legales" className="ulink">mentions légales</Link>.</p>
        <p>Une question ou une réclamation : écrivez-nous sur WhatsApp{phone ? ` au ${phone}` : ""}. Les présentes conditions relèvent du droit béninois.</p>
        {wa && <a href={wa} className="btn btn-ink" target="_blank" rel="noopener" style={{ alignSelf: "flex-start" }}>Écrire sur WhatsApp</a>}
      </Section>

      <p style={{ fontSize: 14, color: "var(--text-2)" }}>
        <Link href="/catalogue" className="ulink">Retour au catalogue</Link>
      </p>
    </div>
  );
}
