-- Merge and Launch keeps coins and Stardust as BigNumbers (the game's Services/Core/Numbers), saved as their
-- "Layer;Exponent" text: the journey's numbers pass what a double holds. A number already saved is kept as its
-- text ("1234", "1.5e+20"), which the game reads back too.
ALTER TABLE "MalPlayerStats"
    ALTER COLUMN "coins" DROP DEFAULT,
    ALTER COLUMN "coins" SET DATA TYPE TEXT USING "coins"::text,
    ALTER COLUMN "coins" SET DEFAULT '0;0',
    ALTER COLUMN "stardust" DROP DEFAULT,
    ALTER COLUMN "stardust" SET DATA TYPE TEXT USING "stardust"::text,
    ALTER COLUMN "stardust" SET DEFAULT '0;0';
