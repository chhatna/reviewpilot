export interface Overview {
  totalReviews: number;
  completedReviews: number;
  failedReviews: number;
  totalFindings: number;
  openFindings: number;
  acceptedFindings: number;
  dismissedFindings: number;
  acceptanceRate: number | null;
  avgDurationMs: number | null;
  avgFindingsPerReview: number | null;
}

export interface CountBucket {
  key: string;
  count: number;
}

export interface TimelinePoint {
  date: string;
  reviews: number;
  findings: number;
}

export interface TopRule {
  ruleId: string;
  title: string;
  count: number;
}

export interface ReviewSummary {
  id: number;
  owner: string;
  name: string;
  number: number;
  title: string | null;
  status: string;
  findings: number;
  createdAt: string;
}

export interface MetricsResponse {
  overview: Overview;
  byCategory: CountBucket[];
  bySeverity: CountBucket[];
  bySource: CountBucket[];
  timeline: TimelinePoint[];
  topRules: TopRule[];
  recentReviews: ReviewSummary[];
}
