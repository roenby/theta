import { defineMessages } from "../../lib/i18n.ts";

/**
 * The import's refusals, as a member reads them on the import page. The
 * Greenlandic is Danish until it has been reviewed — this is an experiment in
 * a handful of groups.
 */
const da = {
  onlyMembers: "Kun gruppens medlemmer kan flytte deres opslag fra Facebook hertil",
  onlyAdmins: "Kun gruppens administratorer kan ændre gruppens valg for flytningen",
  pausedInFuture: "Datoen for pausen kan ikke ligge efter i dag.",
  alreadyImported: "Du har allerede flyttet dine opslag hertil. Fjern dem først, hvis du vil gøre det igen.",
  nothingToUndo: "Du har ikke flyttet noget hertil",
  moveCancelled: "Gruppens administrator har afbrudt flytningen fra Facebook, så der kan ikke flyttes noget lige nu.",
};

export default defineMessages({
  da,
  en: {
    onlyMembers: "Only the group's members can move their posts here from Facebook",
    onlyAdmins: "Only the group's admins can change the group's choices for the move",
    pausedInFuture: "The day of the pause cannot be after today.",
    alreadyImported: "You have already moved your posts here. Remove them first if you want to do it again.",
    nothingToUndo: "You have not moved anything here",
    moveCancelled: "The group's admin has cancelled the move from Facebook, so nothing can be moved right now.",
  },
  // Danish until the Greenlandic review (OSO-1031).
  kl: da,
});
