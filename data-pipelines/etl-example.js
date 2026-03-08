/*
 * Example ETL job
 *
 * This script demonstrates how a data pipeline might extract raw data, transform
 * it into a set of features, and write the result to a file.  In practice,
 * this would interact with databases, message brokers or distributed file systems.
 */

const fs = require('fs');

async function runETL() {
  // Extract
  console.log('Extracting records…');
  const rawData = [
    { id: 1, amount: 100, age: 45, default: 0 },
    { id: 2, amount: 200, age: 32, default: 1 },
    { id: 3, amount: 50, age: 27, default: 0 },
  ];

  // Transform
  console.log('Transforming data…');
  const features = rawData.map(r => ({
    id: r.id,
    logAmount: Math.log1p(r.amount),
    isYoung: r.age < 30 ? 1 : 0,
    target: r.default,
  }));

  // Load
  console.log('Loading features…');
  fs.writeFileSync('features.json', JSON.stringify(features, null, 2));
  console.log('ETL complete.  Data written to features.json');
}

runETL().catch(err => console.error(err));