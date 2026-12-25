import type { Metadata } from "next";
import { Lock } from "lucide-react";
import { LIBELLES_PERMISSIONS } from "@restoeat/shared";
import {
  Badge,
  Bouton,
  Carte,
  Cellule,
  DescriptionCarte,
  EnTete,
  Tableau,
  TitreCarte,
} from "@/components/ui";
import { formaterDateHeure } from "@/lib/dates";
import { fonctionnalitesRestaurant } from "@/modules/abonnements/requetes";
import {
  annulerInvitation,
  attribuerCodeEmploye,
  changerRoleEmploye,
  creerCompteIdentifiant,
  definirPermissionsEmploye,
  enregistrerRolePersonnalise,
  inviterEmploye,
  retirerEmploye,
  supprimerRolePersonnalise,
} from "@/modules/equipe/actions";
import { FormulaireSimple } from "@/modules/catalogue/composants/formulaire-simple";
import { ActionsMembre } from "@/modules/equipe/composants/actions-membre";
import { FormulaireCompteIdentifiant } from "@/modules/equipe/composants/formulaire-compte-identifiant";
import { FormulaireInvitation } from "@/modules/equipe/composants/formulaire-invitation";
import { FormulairePermissionsEmploye } from "@/modules/equipe/composants/formulaire-permissions-employe";
import { FormulaireRolePersonnalise } from "@/modules/equipe/composants/formulaire-role-personnalise";
import {
  equipeRestaurant,
  invitationsEnAttente,
  monNiveau,
  permissionsParticulieres,
  rolesRestaurant,
} from "@/modules/equipe/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Équipe" };

export default async function PageEquipe({ params }: { params: Promise<{ restaurant: string }> }) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "employes.gerer");
  if (!contexte) return null;
  const { restaurant, resume, permissions, support } = contexte;

  const [membres, roles, invitations, fonctionnalites, particulieres] = await Promise.all([
    equipeRestaurant(restaurant.id),
    rolesRestaurant(restaurant.id),
    invitationsEnAttente(restaurant.id),
    fonctionnalitesRestaurant(restaurant.id),
    permissionsParticulieres(restaurant.id),
  ]);
  const premium =
    fonctionnalites.find((fonctionnalite) => fonctionnalite.code === "permissions_personnalisees")
      ?.active ?? false;
  const niveau = monNiveau(roles, resume.roleCode, support !== null);
  const rolesAttribuables = roles
    .filter((role) => role.niveau <= niveau && (role.systeme || premium))
    .map((role) => ({ valeur: role.id, libelle: role.nom }));
  const nomRole = new Map(roles.map((role) => [role.id, role.nom]));
  const permissionsRole = new Map(roles.map((role) => [role.id, role.permissions]));
  const actifs = membres.filter((membre) => membre.actif);
  const anciens = membres.filter((membre) => !membre.actif);
  const rolesPersonnalises = roles.filter((role) => !role.systeme);

  return (
    <>
      <h1 className="text-2xl font-bold">Équipe</h1>

      <Carte>
        <TitreCarte>Membres de l&apos;équipe</TitreCarte>
        <DescriptionCarte>
          Chacun ne voit que ce que son rôle permet. Une personne retirée perd l&apos;accès tout de
          suite ; ses actions passées restent à son nom.
        </DescriptionCarte>
        <div className="mt-4">
          <Tableau>
            <thead>
              <tr>
                <EnTete>Nom</EnTete>
                <EnTete>Connexion</EnTete>
                <EnTete>Rôle</EnTete>
                <EnTete>Code employé</EnTete>
                <EnTete>Actions</EnTete>
              </tr>
            </thead>
            <tbody>
              {actifs.map((membre) => {
                const nom = `${membre.prenom} ${membre.nom}`.trim() || "Sans nom";
                const modifiable = membre.roleNiveau <= niveau;
                const ajouts = particulieres.get(membre.employeId);
                return (
                  <tr key={membre.employeId}>
                    <Cellule className="font-medium">{nom}</Cellule>
                    <Cellule className="text-texte-doux">
                      {membre.identifiant ? `Identifiant : ${membre.identifiant}` : membre.email}
                    </Cellule>
                    <Cellule>
                      <Badge>{membre.roleNom}</Badge>
                      {ajouts && ajouts.size > 0 ? (
                        <ul className="mt-1 text-xs text-texte-doux">
                          {[...ajouts].map(([permission, accordee]) => (
                            <li key={permission}>
                              {accordee ? "+ " : "− "}
                              {LIBELLES_PERMISSIONS[permission]}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </Cellule>
                    <Cellule>
                      {membre.pinDefini ? <Badge ton="succes">Défini</Badge> : <Badge>Aucun</Badge>}
                      <div className="mt-2">
                        <FormulaireSimple
                          action={attribuerCodeEmploye.bind(null, restaurant.id, membre.employeId)}
                          nom={`Code employé de ${nom}`}
                          libelleBouton={membre.pinDefini ? "Changer" : "Attribuer"}
                          champs={[
                            {
                              type: "texte",
                              name: "code",
                              libelle: "Nouveau code",
                              inputMode: "numeric",
                            },
                          ]}
                        />
                      </div>
                    </Cellule>
                    <Cellule>
                      {modifiable ? (
                        <div className="flex flex-col gap-2">
                          <ActionsMembre
                            nom={nom}
                            roleId={membre.roleId}
                            roles={rolesAttribuables}
                            changerRole={changerRoleEmploye.bind(
                              null,
                              restaurant.id,
                              membre.employeId,
                            )}
                            retirer={retirerEmploye.bind(null, restaurant.id, membre.employeId)}
                          />
                          {premium ? (
                            <FormulairePermissionsEmploye
                              nom={nom}
                              permissionsAttribuables={permissions}
                              permissionsRole={permissionsRole.get(membre.roleId) ?? []}
                              particulieres={[...(ajouts ?? [])]}
                              action={definirPermissionsEmploye.bind(
                                null,
                                restaurant.id,
                                membre.employeId,
                              )}
                            />
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-xs text-texte-doux">Rôle supérieur au vôtre</span>
                      )}
                    </Cellule>
                  </tr>
                );
              })}
            </tbody>
          </Tableau>
        </div>
        {anciens.length > 0 ? (
          <p className="mt-3 text-sm text-texte-doux">
            Anciens membres :{" "}
            {anciens.map((membre) => `${membre.prenom} ${membre.nom}`.trim()).join(", ")}
          </p>
        ) : null}
      </Carte>

      <Carte>
        <TitreCarte>Inviter une personne</TitreCarte>
        <DescriptionCarte>
          Elle reçoit un e-mail, ou vous lui transmettez le lien. L&apos;invitation est valable 7
          jours et uniquement pour cette adresse.
        </DescriptionCarte>
        <div className="mt-4">
          <FormulaireInvitation
            action={inviterEmploye.bind(null, restaurant.id)}
            roles={rolesAttribuables}
          />
        </div>
        {invitations.length > 0 ? (
          <div className="mt-4 flex flex-col gap-2">
            <h3 className="text-sm font-semibold">Invitations en attente</h3>
            <ul className="flex flex-col gap-2">
              {invitations.map((invitation) => (
                <li
                  key={invitation.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-bordure px-3 py-2 text-sm"
                >
                  <span>
                    {invitation.email} · {nomRole.get(invitation.roleId) ?? "Rôle"} · expire le{" "}
                    {formaterDateHeure(invitation.expireLe, restaurant.fuseauHoraire)}
                  </span>
                  <form action={annulerInvitation.bind(null, restaurant.id, invitation.id)}>
                    <Bouton type="submit" variante="fantome" taille="petite">
                      Annuler l&apos;invitation
                    </Bouton>
                  </form>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Carte>

      <Carte>
        <TitreCarte>Créer un compte sans e-mail</TitreCarte>
        <DescriptionCarte>
          Pour un employé qui n&apos;a pas d&apos;adresse e-mail : il se connecte avec un
          identifiant et un mot de passe que vous lui donnez.
        </DescriptionCarte>
        <div className="mt-4">
          <FormulaireCompteIdentifiant
            action={creerCompteIdentifiant.bind(null, restaurant.id)}
            roles={rolesAttribuables}
          />
        </div>
      </Carte>

      <Carte>
        <TitreCarte className="flex items-center gap-2">
          Rôles personnalisés{" "}
          {premium ? null : (
            <Badge ton="premium">
              <Lock className="size-3" aria-hidden /> Premium
            </Badge>
          )}
        </TitreCarte>
        {premium ? (
          <>
            <DescriptionCarte>
              Créez vos propres rôles et ajoutez ou retirez une permission à une personne. Vous ne
              pouvez donner que des permissions que vous avez vous-même.
            </DescriptionCarte>
            <div className="mt-4 flex flex-col gap-6">
              {rolesPersonnalises.map((role) => (
                <div key={role.id} className="rounded-xl border border-bordure p-4">
                  <FormulaireRolePersonnalise
                    action={enregistrerRolePersonnalise.bind(null, restaurant.id, role.id)}
                    supprimer={supprimerRolePersonnalise.bind(null, restaurant.id, role.id)}
                    permissionsAttribuables={permissions}
                    initial={{ nom: role.nom, permissions: role.permissions }}
                    membres={actifs
                      .filter((membre) => membre.roleId === role.id)
                      .map((membre) => `${membre.prenom} ${membre.nom}`.trim() || "Sans nom")}
                  />
                </div>
              ))}
              <div>
                <h3 className="mb-2 text-sm font-semibold">Nouveau rôle</h3>
                <FormulaireRolePersonnalise
                  action={enregistrerRolePersonnalise.bind(null, restaurant.id, null)}
                  permissionsAttribuables={permissions}
                />
              </div>
            </div>
          </>
        ) : (
          <DescriptionCarte>
            Avec la formule Premium, créez vos propres rôles et ajustez les permissions de chaque
            personne. Les rôles prédéfinis restent disponibles dans toutes les formules.
          </DescriptionCarte>
        )}
      </Carte>
    </>
  );
}
