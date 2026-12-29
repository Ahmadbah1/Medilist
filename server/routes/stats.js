// Statistiques publiques (aucun chiffre inventé : uniquement des données réelles)
import { Router } from 'express';
import { db } from '../db.js';
import { asyncHandler } from './helpers.js';
import { priceReportRows } from '../queries.js';

const router = Router();

router.get(
  '/',
  asyncHandler((req, res) => {
    const count = (sql) => db.prepare(sql).get().n;
    const stats = {
      medicines: count("SELECT COUNT(*) n FROM medicine WHERE status='ACTIVE'"),
      priceReports: count("SELECT COUNT(*) n FROM price_report WHERE status='ACTIVE'"),
      pharmacies: count('SELECT COUNT(*) n FROM pharmacy'),
      verifiedPharmacies: count("SELECT COUNT(*) n FROM pharmacy WHERE verificationStatus='VERIFIED'"),
      users: count("SELECT COUNT(*) n FROM users WHERE status='ACTIVE'"),
      contributors: count("SELECT COUNT(DISTINCT authorId) n FROM price_report"),
      cities: count('SELECT COUNT(*) n FROM city'),
      neighborhoods: count('SELECT COUNT(*) n FROM neighborhood'),
      regions: count('SELECT COUNT(*) n FROM region'),
      posts: count("SELECT COUNT(*) n FROM post WHERE status='PUBLISHED'"),
      confirmations: count('SELECT COUNT(*) n FROM price_confirmation'),
      promotions: count("SELECT COUNT(*) n FROM price_report WHERE status='ACTIVE' AND priceType='PROMOTIONAL'")
    };

    const recentPrices = priceReportRows({ status: 'ACTIVE', sort: 'recent', limit: 8 });
    const popularMedicines = db
      .prepare(
        `SELECT m.id, m.commercialName, m.dosage, m.dosageUnit, COUNT(pr.id) n
         FROM medicine m JOIN price_report pr ON pr.medicineId = m.id AND pr.status='ACTIVE'
         GROUP BY m.id ORDER BY n DESC LIMIT 8`
      )
      .all();
    const activeCities = db
      .prepare(
        `SELECT c.id, c.name, r.name AS region, COUNT(pr.id) n
         FROM city c JOIN region r ON r.id=c.regionId
         JOIN pharmacy p ON p.cityId=c.id
         JOIN price_report pr ON pr.pharmacyId=p.id AND pr.status='ACTIVE'
         GROUP BY c.id ORDER BY n DESC LIMIT 10`
      )
      .all();
    const recentContributions = db
      .prepare(
        `SELECT pr.id, pr.price, pr.priceType, pr.observedAt, pr.trustScore, u.username,
                m.commercialName, p.name AS pharmacyName
         FROM price_report pr JOIN users u ON u.id=pr.authorId
         JOIN medicine m ON m.id=pr.medicineId JOIN pharmacy p ON p.id=pr.pharmacyId
         WHERE pr.status='ACTIVE' ORDER BY pr.createdAt DESC LIMIT 8`
      )
      .all();

    res.json({ stats, recentPrices, popularMedicines, activeCities, recentContributions });
  })
);

export default router;
