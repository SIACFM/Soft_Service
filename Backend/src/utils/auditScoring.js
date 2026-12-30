const MAX_RATING = 3;

const sum = (items, pick) => items.reduce((total, item) => total + pick(item), 0);
const round2 = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
const weightOf = (score) => Number(score.component.weight);
const isApplicable = (score) => score.percentage !== null;

function scoreComponent(component, answers) {
  const rated = component.questions.filter((q) => answers.get(q.id).rating !== null);
  const earnedPoints = sum(rated, (q) => q.weight * answers.get(q.id).rating);
  const maxPoints = MAX_RATING * sum(rated, (q) => q.weight);
  const percentage = maxPoints ? (earnedPoints / maxPoints) * 100 : null;

  return { component, earnedPoints, maxPoints, percentage };
}

// A component that is entirely N/A drops out; its weight is shared by the others,
// so the adjusted weights add up to the same total as the original ones.
function scoreAudit(components, answers) {
  const scores = components.map((component) => scoreComponent(component, answers));
  const totalWeight = sum(scores, weightOf);
  const applicableWeight = sum(scores.filter(isApplicable), weightOf);

  const adjusted = scores.map((score) => ({
    ...score,
    adjustedWeight: isApplicable(score) ? (weightOf(score) * totalWeight) / applicableWeight : 0,
  }));

  const weightedSum = sum(adjusted.filter(isApplicable), (s) => s.percentage * s.adjustedWeight);

  return { components: adjusted, total: round2(weightedSum / totalWeight) };
}

module.exports = { scoreAudit, round2 };