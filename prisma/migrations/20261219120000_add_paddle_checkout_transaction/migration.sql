-- CreateTable
CREATE TABLE "paddle_checkout_transaction" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "paddle_checkout_transaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "paddle_checkout_transaction_transactionId_key" ON "paddle_checkout_transaction"("transactionId");

-- CreateIndex
CREATE INDEX "paddle_checkout_transaction_userId_idx" ON "paddle_checkout_transaction"("userId");

-- AddForeignKey
ALTER TABLE "paddle_checkout_transaction" ADD CONSTRAINT "paddle_checkout_transaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
