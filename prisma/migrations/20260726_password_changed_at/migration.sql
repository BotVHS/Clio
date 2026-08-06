-- ISO/IEC 27001:2022 A.8.5 — invalidació de sessions en canviar la contrasenya.
-- Els JWT emesos abans d'aquesta marca es rebutgen a la revalidació de sessió.
ALTER TABLE "User" ADD COLUMN "passwordChangedAt" TIMESTAMP(3);
