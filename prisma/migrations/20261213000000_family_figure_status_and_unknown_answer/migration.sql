-- Status figur: alive | deceased | unknown. Figur yang sudah wafat tetap diisi (hasab tetap melekat).
ALTER TABLE "family_figures" ADD COLUMN "status" VARCHAR(20) NOT NULL DEFAULT 'alive';
-- Data lama: figur yang di-skip tidak bisa dibedakan antara wafat dan tidak dikenal -> 'unknown'
UPDATE "family_figures" SET "status" = 'unknown' WHERE "is_known" = false;

-- Jawaban "tidak tahu" disimpan sebagai NULL dan tidak dihitung dalam skor
ALTER TABLE "family_answers" ALTER COLUMN "value" DROP NOT NULL;

-- Perjelas soal Tarbiyah: pola asuh figur kepada anak-anaknya sendiri (bisa dijawab untuk figur yang sudah wafat)
UPDATE "family_questions" SET "text" = 'Saat membesarkan anak-anaknya, figur ini terbiasa mengajak anak berdiskusi dan menghargai pendapat/sudut pandang anak.' WHERE "code" = 'D5_O1';
UPDATE "family_questions" SET "text" = 'Saat membesarkan anak-anaknya, figur ini memfasilitasi dan memberi kebebasan anak untuk mencoba berbagai macam hobi/minat.' WHERE "code" = 'D5_O2';
UPDATE "family_questions" SET "text" = 'Saat membesarkan anak-anaknya, figur ini mendidik lebih banyak melalui contoh perilaku nyata dibanding teguran lisan.' WHERE "code" = 'D5_O3';
UPDATE "family_questions" SET "text" = 'Saat membesarkan anak-anaknya, figur ini sering mengekspresikan rasa sayang, pujian, dan pelukan secara terbuka.' WHERE "code" = 'D5_O4';
UPDATE "family_questions" SET "text" = 'Saat membesarkan anak-anaknya, figur ini menerapkan aturan rumah yang konsisten, jelas, dan membangun ketertiban.' WHERE "code" = 'D5_O5';
UPDATE "family_questions" SET "text" = 'Saat membesarkan anak-anaknya, figur ini lebih menghargai usaha dan proses belajar anak daripada sekadar hasil akhir/nilai.' WHERE "code" = 'D5_O6';
