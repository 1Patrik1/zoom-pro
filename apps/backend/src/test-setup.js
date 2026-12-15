// Testovací prostředí — db.js validuje env už při importu, testy nesmí sahat na reálnou DB.
process.env.DATABASE_URL ||= 'postgres://test:test@127.0.0.1:5432/zoom_pro_test';
process.env.JWT_SECRET ||= 'test-only-secret-not-for-production-0123456789';
