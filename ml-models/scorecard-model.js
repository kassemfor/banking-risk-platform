/*
 * Credit scorecard used by the underwriting and monitoring services.
 *
 * This is still a static artefact, but the feature set and coefficients now
 * resemble a practical SME / mid-market lending scorecard.
 */

const model = {
  modelId: 'credit-scorecard-v3.4',
  intercept: -2.85,
  coefficients: {
    scoreNormalized: -3.35,
    utilization: 1.45,
    delinquencies12m: 0.42,
    leverage: 0.84,
    dscrShortfall: 1.9,
    collateralBuffer: -0.92,
    sectorStress: 0.88,
    fraudRisk: 2.2,
    tenurePenalty: 0.57,
    unsecuredRatio: 0.76,
  },
  transform(features) {
    return {
      scoreNormalized: features.scoreNormalized,
      utilization: features.utilization,
      delinquencies12m: features.delinquencies12m,
      leverage: features.leverage,
      dscrShortfall: Math.max(1.25 - features.dscr, 0),
      collateralBuffer: Math.max(features.collateralCoverage - 1, 0),
      sectorStress: features.sectorStress,
      fraudRisk: features.fraudRisk,
      tenurePenalty: features.tenurePenalty,
      unsecuredRatio: features.unsecuredRatio,
    };
  },
  score(features) {
    const transformed = this.transform(features);
    return Object.entries(this.coefficients).reduce(
      (total, [feature, coefficient]) => total + (transformed[feature] * coefficient),
      this.intercept
    );
  },
  predict(features) {
    const z = this.score(features);
    const probability = 1 / (1 + Math.exp(-z));
    return Math.min(Math.max(probability, 0.001), 0.99);
  },
  explain(features) {
    const transformed = this.transform(features);
    return Object.entries(this.coefficients)
      .map(([feature, coefficient]) => ({
        feature,
        contribution: transformed[feature] * coefficient,
      }))
      .sort((left, right) => Math.abs(right.contribution) - Math.abs(left.contribution));
  },
};

module.exports = model;
