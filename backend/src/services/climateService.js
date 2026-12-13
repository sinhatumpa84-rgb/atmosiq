const axios = require('axios');
const logger = require('../utils/logger');

class ClimateService {
  /**
   * Fetch multi-year climate trends for coordinates
   */
  async getClimateTrends({ lat, lon, years = 10 }) {
    const currentYear = new Date().getFullYear();
    const startYear = currentYear - years;
    const from = `${startYear}-01-01`;
    const to = `${currentYear - 1}-12-31`;

    try {
      const response = await axios.get('https://archive-api.open-meteo.com/v1/archive', {
        params: {
          latitude: lat,
          longitude: lon,
          start_date: from,
          end_date: to,
          daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum',
          timezone: 'auto'
        },
        timeout: 12000
      });

      const daily = response.data.daily || {};
      const yearlyStats = {};

      (daily.time || []).forEach((dateStr, idx) => {
        const year = dateStr.substring(0, 4);
        if (!yearlyStats[year]) {
          yearlyStats[year] = {
            year,
            tempMaxSum: 0,
            tempMinSum: 0,
            rainfallSum: 0,
            count: 0
          };
        }
        yearlyStats[year].tempMaxSum += daily.temperature_2m_max?.[idx] || 0;
        yearlyStats[year].tempMinSum += daily.temperature_2m_min?.[idx] || 0;
        yearlyStats[year].rainfallSum += daily.precipitation_sum?.[idx] || 0;
        yearlyStats[year].count += 1;
      });

      const trends = Object.values(yearlyStats).map(stat => ({
        year: parseInt(stat.year, 10),
        avgMaxTemp: +(stat.tempMaxSum / stat.count).toFixed(2),
        avgMinTemp: +(stat.tempMinSum / stat.count).toFixed(2),
        totalAnnualRainfall: +stat.rainfallSum.toFixed(2)
      }));

      return {
        latitude: lat,
        longitude: lon,
        periodYears: years,
        trends,
        source: 'Open-Meteo Historical Climate Archive'
      };
    } catch (err) {
      logger.error('Failed to fetch historical climate trends:', err.message);
      throw new Error(`Open-Meteo historical climate unavailable: ${err.message}`);
    }
  }
}

module.exports = new ClimateService();
