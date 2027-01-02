// Envoi d'e-mails transactionnels (récupération de mot de passe)
// Configuration par variables d'environnement (SMTP standard, ex. Brevo —
// plan gratuit 300 e-mails/jour : smtp-relay.brevo.com:587).
// Sans SMTP_HOST/SMTP_USER/SMTP_PASS, mode « stub » : le lien est écrit dans
// les logs du serveur (développement/démonstration uniquement).
import nodemailer from 'nodemailer';

let transporter = null;

export function isMailConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getTransporter() {
  if (transporter) return transporter;
  const port = Number(process.env.SMTP_PORT || 587);
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: process.env.SMTP_SECURE === 'true' || port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000
  });
  return transporter;
}

function fromAddress() {
  return process.env.SMTP_FROM || 'MediList <no-reply@localhost>';
}

// URL publique du lien de réinitialisation (page /reinitialiser du frontend).
// APP_URL doit être définie en production (domaine public du site) ; à défaut,
// on reconstruit l'origine depuis la requête entrante.
export function resetUrlFor(req, token) {
  const base = (process.env.APP_URL || '').replace(/\/+$/, '');
  const urlBase = base || `${req.protocol}://${req.get('host')}`;
  return `${urlBase}/reinitialiser?token=${token}`;
}

function escapeHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

// Envoie le lien de réinitialisation. Ne lève jamais d'exception : un échec
// d'envoi est journalisé côté serveur, la réponse HTTP reste générique
// (aucune information révélée sur l'existence du compte).
export async function sendPasswordResetEmail(email, resetUrl) {
  if (!isMailConfigured()) {
    console.log(`[mail:stub] RESET_PASSWORD pour ${email} -> ${resetUrl}`);
    return { sent: false, stub: true };
  }
  const subject = 'Réinitialisation de votre mot de passe MediList';
  const text = [
    'Bonjour,',
    '',
    'Vous avez demandé la réinitialisation de votre mot de passe MediList.',
    'Cliquez sur le lien suivant (valide 1 heure) :',
    resetUrl,
    '',
    "Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail : votre mot de passe reste inchangé.",
    '',
    '— MediList 🇨🇲 (Initiative citoyenne pour un avenir radieux)'
  ].join('\n');
  const url = escapeHtml(resetUrl);
  const html = [
    '<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:520px;margin:0 auto;color:#0d2f24">',
    '<h2 style="color:#056e4f">Réinitialisation de votre mot de passe</h2>',
    '<p>Vous avez demandé la réinitialisation de votre mot de passe MediList.</p>',
    '<p style="text-align:center;margin:24px 0"><a href="' + url + '" style="background:#089369;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600;display:inline-block">Choisir un nouveau mot de passe</a></p>',
    '<p style="color:#576f65;font-size:14px">Ce lien est valide 1 heure. Si le bouton ci-dessus ne fonctionne pas, copiez ce lien dans votre navigateur :<br>' + url + '</p>',
    "<p style=\"color:#576f65;font-size:14px\">Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail : votre mot de passe reste inchangé.</p>",
    '<p style="color:#576f65;font-size:14px">— MediList 🇨🇲</p>',
    '</div>'
  ].join('\n');
  try {
    await getTransporter().sendMail({ from: fromAddress(), to: email, subject, text, html });
    console.log(`[mail] E-mail de réinitialisation envoyé à ${email}`);
    return { sent: true, stub: false };
  } catch (err) {
    console.error('[mail] Échec envoi e-mail de réinitialisation :', err.message);
    return { sent: false, stub: false, error: err.message };
  }
}

// URL publique du lien de vérification d'e-mail (page /verifier-email du frontend).
export function verifyUrlFor(req, token) {
  const base = (process.env.APP_URL || '').replace(/\/+$/, '');
  const urlBase = base || `${req.protocol}://${req.get('host')}`;
  return `${urlBase}/verifier-email?token=${token}`;
}

// Envoie le lien de confirmation d'adresse e-mail (inscription / renvoi).
// Ne lève jamais d'exception : un échec est journalisé côté serveur.
export async function sendVerificationEmail(email, verifyUrl) {
  if (!isMailConfigured()) {
    console.log(`[mail:stub] VERIFY_EMAIL pour ${email} -> ${verifyUrl}`);
    return { sent: false, stub: true };
  }
  const subject = 'Confirmez votre adresse e-mail MediList';
  const text = [
    'Bonjour,',
    '',
    'Bienvenue sur MediList ! Confirmez votre adresse e-mail en cliquant sur le lien suivant (valide 24 heures) :',
    verifyUrl,
    '',
    "Si vous n'avez pas créé de compte MediList, ignorez cet e-mail.",
    '',
    '— MediList 🇨🇲 (Initiative citoyenne pour un avenir radieux)'
  ].join('\n');
  const url = escapeHtml(verifyUrl);
  const html = [
    '<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:520px;margin:0 auto;color:#0d2f24">',
    '<h2 style="color:#056e4f">Confirmez votre e-mail</h2>',
    '<p>Bienvenue sur MediList ! Cliquez sur le bouton ci-dessous pour confirmer votre adresse e-mail.</p>',
    '<p style="text-align:center;margin:24px 0"><a href="' + url + '" style="background:#089369;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600;display:inline-block">✅ Vérifier mon e-mail</a></p>',
    '<p style="color:#576f65;font-size:14px">Ce lien est valide 24 heures. S’il ne fonctionne pas, copiez-le dans votre navigateur :<br>' + url + '</p>',
    "<p style=\"color:#576f65;font-size:14px\">Si vous n'avez pas créé de compte MediList, ignorez cet e-mail.</p>",
    '<p style="color:#576f65;font-size:14px">— MediList 🇨🇲</p>',
    '</div>'
  ].join('\n');
  try {
    await getTransporter().sendMail({ from: fromAddress(), to: email, subject, text, html });
    console.log(`[mail] E-mail de vérification envoyé à ${email}`);
    return { sent: true, stub: false };
  } catch (err) {
    console.error('[mail] Échec envoi e-mail de vérification :', err.message);
    return { sent: false, stub: false, error: err.message };
  }
}

// Changement d'adresse e-mail : même page de confirmation (/verifier-email),
// le jeton CHANGE_EMAIL bascule l'adresse seulement après confirmation.
export async function sendEmailChangeEmail(email, verifyUrl) {
  if (!isMailConfigured()) {
    console.log(`[mail:stub] CHANGE_EMAIL pour ${email} -> ${verifyUrl}`);
    return { sent: false, stub: true };
  }
  const subject = 'Confirmez votre nouvelle adresse e-mail MediList';
  const text = [
    'Bonjour,',
    '',
    'Vous avez demandé à utiliser cette adresse comme nouvel e-mail de votre compte MediList.',
    'Confirmez en cliquant sur le lien suivant (valide 24 heures) :',
    verifyUrl,
    '',
    "Votre adresse actuelle reste inchangée tant que ce lien n'est pas cliqué.",
    "Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.",
    '',
    '— MediList 🇨🇲 (Initiative citoyenne pour un avenir radieux)'
  ].join('\n');
  const url = escapeHtml(verifyUrl);
  const html = [
    '<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:520px;margin:0 auto;color:#0d2f24">',
    '<h2 style="color:#056e4f">Confirmez votre nouvelle adresse e-mail</h2>',
    '<p>Vous avez demandé à utiliser cette adresse comme nouvel e-mail de votre compte MediList. Cliquez sur le bouton ci-dessous pour valider le changement.</p>',
    '<p style="text-align:center;margin:24px 0"><a href="' + url + '" style="background:#089369;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600;display:inline-block">✅ Confirmer le changement</a></p>',
    '<p style="color:#576f65;font-size:14px">Ce lien est valide 24 heures. Votre adresse actuelle reste inchangée tant qu’il n’est pas cliqué. S’il ne fonctionne pas, copiez-le dans votre navigateur :<br>' + url + '</p>',
    "<p style=\\\"color:#576f65;font-size:14px\\\">Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.</p>",
    '<p style="color:#576f65;font-size:14px">— MediList 🇨🇲</p>',
    '</div>'
  ].join('\n');
  try {
    await getTransporter().sendMail({ from: fromAddress(), to: email, subject, text, html });
    console.log(`[mail] E-mail de changement envoyé à ${email}`);
    return { sent: true, stub: false };
  } catch (err) {
    console.error('[mail] Échec envoi e-mail de changement :', err.message);
    return { sent: false, stub: false, error: err.message };
  }
}
