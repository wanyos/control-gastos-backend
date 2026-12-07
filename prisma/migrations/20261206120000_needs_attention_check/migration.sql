-- Feature 73 `needs-attention-checked`: the table where the human checks an
-- element of GET /api/needs-attention that has no other way to be resolved.
-- Only creates the enum, the table, its unique indexes and its foreign keys:
-- the table is born EMPTY and no existing row changes.
-- CreateEnum
CREATE TYPE "NeedsAttentionCheckList" AS ENUM ('uncertainPurchases', 'doubtfulDeposits', 'gaps');

-- CreateTable
CREATE TABLE "NeedsAttentionCheck" (
    "id" SERIAL NOT NULL,
    "list" "NeedsAttentionCheckList" NOT NULL,
    "movementId" INTEGER,
    "accountId" INTEGER,
    "productId" INTEGER,
    "gapFrom" DATE,
    "gapTo" DATE,
    "note" TEXT,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NeedsAttentionCheck_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "NeedsAttentionCheck_list_movementId_key" ON "NeedsAttentionCheck"("list", "movementId");

-- CreateIndex
CREATE UNIQUE INDEX "NeedsAttentionCheck_accountId_gapFrom_gapTo_key" ON "NeedsAttentionCheck"("accountId", "gapFrom", "gapTo");

-- CreateIndex
CREATE UNIQUE INDEX "NeedsAttentionCheck_productId_gapFrom_gapTo_key" ON "NeedsAttentionCheck"("productId", "gapFrom", "gapTo");

-- AddForeignKey
ALTER TABLE "NeedsAttentionCheck" ADD CONSTRAINT "NeedsAttentionCheck_movementId_fkey" FOREIGN KEY ("movementId") REFERENCES "Movement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NeedsAttentionCheck" ADD CONSTRAINT "NeedsAttentionCheck_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NeedsAttentionCheck" ADD CONSTRAINT "NeedsAttentionCheck_productId_fkey" FOREIGN KEY ("productId") REFERENCES "InvestmentProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;

