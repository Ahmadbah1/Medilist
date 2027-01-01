// Conditions d'utilisation et confidentialité — version courte et lisible,
// affichée depuis le pied de page et liée à la case de consentement à l'inscription.
import { Link } from 'react-router-dom';

export default function Conditions() {
  return (
    <div className="container" style={{ maxWidth: 760 }}>
      <div className="page-head">
        <div className="breadcrumb"><Link to="/">Accueil</Link> › Conditions d’utilisation</div>
        <h1>📜 Conditions d’utilisation</h1>
        <p className="muted">MediList — initiative citoyenne camerounaise de comparaison communautaire de prix de médicaments. Dernière mise à jour : 2026.</p>
      </div>

      <div className="card">
        <h2>1. Objet du service</h2>
        <p>
          MediList permet aux citoyens de rechercher des médicaments, de comparer les prix relevés par la
          communauté dans les pharmacies du Cameroun, de publier leurs propres relevés, de les confirmer et
          de les signaler. Les prix affichés sont des <strong>données communautaires indicatives</strong> :
          ils ne constituent ni une garantie de disponibilité, ni un engagement de prix de la part d’une
          pharmacie. Le prix réel est celui pratiqué en officine au moment de votre visite.
        </p>

        <h2 className="mt">2. Pas un avis médical</h2>
        <p>
          MediList ne fournit <strong>aucun avis, diagnostic ni recommandation médicale</strong> et ne remplace
          en rien l’avis d’un médecin ou d’un pharmacien. En cas de doute sur un traitement, demandez toujours
          conseil à un professionnel de santé. En cas d’urgence, contactez immédiatement les secours.
        </p>

        <h2 className="mt">3. Votre compte</h2>
        <p>
          Vous êtes responsable de l’exactitude des informations fournies à l’inscription et de la
          confidentialité de votre mot de passe. Vérifier votre adresse e-mail (lien reçu à l’inscription)
          sécurise votre compte et vous permet de le récupérer. MediList peut suspendre ou supprimer un compte
          en cas d’abus, de fraude ou de non-respect des présentes conditions, après examen.
        </p>

        <h2 className="mt">4. Publications et prix</h2>
        <p>
          En publiant un prix, vous attestez l’avoir observé réellement et vous vous engagez à ne pas publier
          d’information fausse ou trompeuse. Les preuves jointes (photo de ticket, de rayon…) doivent être
          authentiques. Les contributions sont évaluées par la communauté (confirmations, signalements) et
          peuvent être modérées. Le <em>Trust Score</em> est un indicateur de confiance calculé automatiquement ;
          il ne certifie pas l’exactitude d’un prix.
        </p>

        <h2 className="mt">5. Fiches pharmacies</h2>
        <p>
          Les pharmacies peuvent revendiquer leur fiche et la compléter (horaires, téléphone, position GPS).
          La vérification d’une pharmacie confirme son identité ; elle ne garantit ni ses prix ni la fraîcheur
          des relevés la concernant. Aucun classement préférentiel ne peut être acheté.
        </p>

        <h2 className="mt">6. Données personnelles</h2>
        <p>
          Votre <strong>e-mail et votre numéro de téléphone ne sont jamais affichés publiquement</strong>. La
          géolocalisation (« Autour de moi », carte) est <strong>ponctuelle</strong> : votre position sert
          uniquement à trier les pharmacies par distance au moment de la requête et n’est <strong>jamais
          enregistrée</strong>. Nous utilisons des cookies strictement nécessaires (session de connexion et
          protection CSRF). Les preuves photo que vous publiez sont visibles par les autres utilisateurs :
          n’y faites pas figurer d’informations personnelles inutiles (nom complet sur un ticket, etc.).
        </p>

        <h2 className="mt">7. Responsabilité</h2>
        <p>
          MediList est un projet citoyen bénévole, fourni « en l’état ». Malgré nos efforts de modération,
          nous ne pouvons garantir l’exhaustivité ou l’actualité permanente des données communautaires.
        </p>

        <h2 className="mt">8. Contact</h2>
        <p>
          Une question, un signalement, une demande de suppression de compte ou de données personnelles ?
          Passez par la page <Link to="/communaute">Communauté</Link> ou signalez tout contenu depuis sa page.
          Merci de contribuer à des prix justes et vérifiés pour tout le Cameroun 🇨🇲
        </p>
      </div>
    </div>
  );
}
