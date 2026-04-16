#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const API_BASE = process.env.VENDORSHIELD_API_URL || "https://vendorshield.app";

/* ───── Risk factor weights by category ───── */
const RISK_WEIGHTS: Record<string, Record<string, number>> = {
  financial: {
    "revenue_under_1m": 25, "revenue_1m_10m": 15, "revenue_10m_50m": 8, "revenue_over_50m": 3,
    "years_under_2": 30, "years_2_5": 18, "years_5_10": 10, "years_over_10": 4,
    "no_financial_statements": 20, "unaudited_financials": 12, "audited_financials": 3,
  },
  operational: {
    "no_safety_program": 25, "basic_safety_program": 12, "osha_compliant": 5, "iso_45001": 2,
    "no_quality_system": 20, "basic_qa": 10, "iso_9001": 3,
    "single_location": 10, "multi_location": 5, "nationwide": 3,
    "emr_above_1.2": 30, "emr_1.0_1.2": 15, "emr_below_1.0": 3,
  },
  compliance: {
    "no_insurance": 40, "basic_insurance": 15, "comprehensive_insurance": 5,
    "no_licenses": 35, "some_licenses": 15, "fully_licensed": 3,
    "past_violations": 25, "no_violations": 0,
    "no_bonding": 15, "bonded": 3,
  },
  cyber: {
    "no_cyber_insurance": 20, "basic_cyber": 10, "comprehensive_cyber": 3,
    "no_soc2": 15, "soc2_type1": 8, "soc2_type2": 2,
    "no_data_policy": 20, "basic_data_policy": 8, "gdpr_compliant": 2,
  },
};

/* ───── Industry-specific risk multipliers ───── */
const INDUSTRY_RISK: Record<string, { multiplier: number; factors: string[] }> = {
  "construction": { multiplier: 1.3, factors: ["Worker safety", "OSHA compliance", "Bonding capacity", "Subcontractor management"] },
  "technology": { multiplier: 1.0, factors: ["Data security", "IP protection", "SOC2/ISO compliance", "Business continuity"] },
  "healthcare": { multiplier: 1.4, factors: ["HIPAA compliance", "Malpractice coverage", "Licensing verification", "Patient data handling"] },
  "manufacturing": { multiplier: 1.2, factors: ["Product liability", "Environmental compliance", "Worker safety", "Quality management"] },
  "financial-services": { multiplier: 1.3, factors: ["Regulatory compliance", "Data protection", "E&O coverage", "AML/KYC procedures"] },
  "transportation": { multiplier: 1.2, factors: ["DOT compliance", "Fleet insurance", "Driver qualification", "Hazmat certification"] },
  "energy": { multiplier: 1.4, factors: ["Environmental liability", "Safety certifications", "Pollution coverage", "Regulatory compliance"] },
  "professional-services": { multiplier: 0.9, factors: ["E&O insurance", "Professional licensing", "Conflict of interest", "Data handling"] },
  "food-service": { multiplier: 1.1, factors: ["Health permits", "Food safety certification", "Liability coverage", "Worker safety"] },
  "real-estate": { multiplier: 1.0, factors: ["E&O coverage", "Fair housing compliance", "Trust account handling", "Licensing"] },
};

/* ───── Onboarding checklist templates ───── */
const ONBOARDING_ITEMS: Record<string, string[]> = {
  "general": [
    "W-9 / Tax identification form",
    "Certificate of Insurance (COI) with your company as additional insured",
    "Proof of business registration / articles of incorporation",
    "Vendor information form (contact, banking, remittance details)",
    "Signed master service agreement (MSA)",
    "Non-disclosure agreement (NDA)",
    "Code of conduct / ethics acknowledgment",
    "Background check authorization (key personnel)",
    "References (minimum 3 current clients in similar scope)",
    "Diversity & inclusion questionnaire (if applicable)",
  ],
  "construction": [
    "State contractor license verification",
    "OSHA 10/30-hour training certificates",
    "Experience Modification Rate (EMR) documentation",
    "Safety program documentation",
    "Workers Compensation insurance certificate",
    "Commercial Auto insurance certificate",
    "Umbrella/Excess liability certificate",
    "Performance bond (projects >$100K)",
    "Payment bond (projects >$100K)",
    "Subcontractor management plan",
    "Drug testing program documentation",
    "Equipment inventory and maintenance records",
  ],
  "technology": [
    "SOC 2 Type II report (or ISO 27001 certificate)",
    "Cyber liability insurance certificate",
    "Data processing agreement (DPA)",
    "Penetration test results (last 12 months)",
    "Business continuity / disaster recovery plan",
    "Vulnerability management program documentation",
    "Access control and authentication policies",
    "Data retention and destruction policy",
    "Incident response plan",
    "Subprocessor list",
  ],
  "healthcare": [
    "HIPAA Business Associate Agreement (BAA)",
    "Professional liability / malpractice insurance",
    "State medical licenses (all practitioners)",
    "DEA registration (if applicable)",
    "CLIA certification (if applicable)",
    "Background check results (all staff)",
    "Infection control program documentation",
    "Credentialing documentation",
    "Patient privacy training certificates",
    "Joint Commission accreditation (if applicable)",
  ],
  "financial-services": [
    "Regulatory licenses (state/federal)",
    "Errors & Omissions (E&O) insurance",
    "Fidelity bond",
    "AML/KYC program documentation",
    "SOC 1 / SOC 2 report",
    "Business continuity plan",
    "Cybersecurity assessment results",
    "Compliance officer designation",
    "SEC/FINRA registration (if applicable)",
    "Privacy policy and data handling procedures",
  ],
};

const server = new McpServer({
  name: "vendorshield-vendor-risk",
  version: "0.1.0",
});

/* ─── Tool 1: Assess Vendor Risk ─── */
server.tool(
  "assess_vendor_risk",
  "Score a vendor's risk level (0-100) based on company profile, industry, financials, operational maturity, and compliance posture. Returns risk score, rating, breakdown by category, and specific risk flags with remediation suggestions.",
  {
    companyName: z.string().describe("Vendor company name"),
    industry: z.enum([
      "construction", "technology", "healthcare", "manufacturing",
      "financial-services", "transportation", "energy",
      "professional-services", "food-service", "real-estate", "other",
    ]).describe("Vendor's primary industry"),
    yearsInBusiness: z.number().min(0).describe("Number of years the vendor has been in business"),
    annualRevenue: z.enum(["under_1m", "1m_10m", "10m_50m", "over_50m", "unknown"]).describe("Annual revenue range"),
    employeeCount: z.number().min(1).optional().describe("Number of employees"),
    hasInsurance: z.enum(["none", "basic", "comprehensive"]).describe("Insurance coverage level"),
    hasLicenses: z.enum(["none", "some", "full"]).describe("Required licenses status"),
    safetyProgram: z.enum(["none", "basic", "osha_compliant", "iso_45001"]).optional().describe("Safety program level"),
    qualitySystem: z.enum(["none", "basic", "iso_9001"]).optional().describe("Quality management system"),
    cyberPosture: z.enum(["none", "basic", "soc2", "comprehensive"]).optional().describe("Cybersecurity maturity"),
    pastViolations: z.boolean().optional().describe("Any regulatory violations in past 3 years"),
    emr: z.number().optional().describe("Experience Modification Rate (construction only)"),
  },
  async (params) => {
    let rawScore = 0;
    const flags: string[] = [];
    const breakdown: Record<string, number> = {};

    // Financial risk
    let finScore = 0;
    const revMap: Record<string, string> = {
      under_1m: "revenue_under_1m", "1m_10m": "revenue_1m_10m",
      "10m_50m": "revenue_10m_50m", over_50m: "revenue_over_50m", unknown: "revenue_under_1m",
    };
    finScore += RISK_WEIGHTS.financial[revMap[params.annualRevenue]] || 15;
    if (params.yearsInBusiness < 2) { finScore += 30; flags.push("New vendor (<2 years) — higher default risk"); }
    else if (params.yearsInBusiness < 5) finScore += 18;
    else if (params.yearsInBusiness < 10) finScore += 10;
    else finScore += 4;
    breakdown["Financial"] = Math.min(finScore, 100);

    // Operational risk
    let opsScore = 0;
    const safetyMap: Record<string, string> = { none: "no_safety_program", basic: "basic_safety_program", osha_compliant: "osha_compliant", iso_45001: "iso_45001" };
    if (params.safetyProgram) opsScore += RISK_WEIGHTS.operational[safetyMap[params.safetyProgram]] || 12;
    const qualMap: Record<string, string> = { none: "no_quality_system", basic: "basic_qa", iso_9001: "iso_9001" };
    if (params.qualitySystem) opsScore += RISK_WEIGHTS.operational[qualMap[params.qualitySystem]] || 10;
    if (params.emr !== undefined) {
      if (params.emr > 1.2) { opsScore += 30; flags.push(`High EMR (${params.emr}) — above-average claim history`); }
      else if (params.emr >= 1.0) opsScore += 15;
      else opsScore += 3;
    }
    breakdown["Operational"] = Math.min(opsScore, 100);

    // Compliance risk
    let compScore = 0;
    const insMap: Record<string, string> = { none: "no_insurance", basic: "basic_insurance", comprehensive: "comprehensive_insurance" };
    compScore += RISK_WEIGHTS.compliance[insMap[params.hasInsurance]] || 15;
    if (params.hasInsurance === "none") flags.push("No insurance coverage — critical compliance gap");
    const licMap: Record<string, string> = { none: "no_licenses", some: "some_licenses", full: "fully_licensed" };
    compScore += RISK_WEIGHTS.compliance[licMap[params.hasLicenses]] || 15;
    if (params.hasLicenses === "none") flags.push("No licenses verified — legal and compliance risk");
    if (params.pastViolations) { compScore += 25; flags.push("Past regulatory violations detected — review details"); }
    breakdown["Compliance"] = Math.min(compScore, 100);

    // Cyber risk
    let cyberScore = 0;
    if (params.cyberPosture) {
      const cyberMap: Record<string, number> = { none: 35, basic: 18, soc2: 8, comprehensive: 3 };
      cyberScore = cyberMap[params.cyberPosture] || 18;
      if (params.cyberPosture === "none") flags.push("No cybersecurity program — data breach risk");
    }
    breakdown["Cyber"] = cyberScore;

    // Weighted average
    rawScore = Math.round(
      (breakdown["Financial"] * 0.25 + breakdown["Operational"] * 0.25 +
       breakdown["Compliance"] * 0.35 + breakdown["Cyber"] * 0.15)
    );

    // Industry multiplier
    const ind = INDUSTRY_RISK[params.industry] || { multiplier: 1.0, factors: [] };
    const finalScore = Math.min(Math.round(rawScore * ind.multiplier), 100);

    let rating: string;
    let color: string;
    if (finalScore <= 20) { rating = "Low Risk"; color = "green"; }
    else if (finalScore <= 40) { rating = "Moderate Risk"; color = "yellow"; }
    else if (finalScore <= 60) { rating = "Elevated Risk"; color = "orange"; }
    else if (finalScore <= 80) { rating = "High Risk"; color = "red"; }
    else { rating = "Critical Risk"; color = "red"; }

    const recommendations: string[] = [];
    if (breakdown["Compliance"] > 30) recommendations.push("Request updated COI and license documentation immediately");
    if (breakdown["Financial"] > 25) recommendations.push("Request audited financial statements or bank references");
    if (breakdown["Operational"] > 25) recommendations.push("Require site visit or operational audit before engagement");
    if (breakdown["Cyber"] > 20) recommendations.push("Require cybersecurity assessment or SOC 2 report");
    if (flags.length === 0) recommendations.push("Vendor profile looks good — proceed with standard onboarding");

    return {
      content: [{
        type: "text" as const,
        text: JSON.stringify({
          vendor: params.companyName,
          industry: params.industry,
          riskScore: finalScore,
          rating,
          color,
          breakdown,
          industryMultiplier: ind.multiplier,
          industryRiskFactors: ind.factors,
          flags,
          recommendations,
          assessmentDate: new Date().toISOString().split("T")[0],
          poweredBy: "VendorShield (https://vendorshield.app)",
        }, null, 2),
      }],
    };
  }
);

/* ─── Tool 2: Generate Onboarding Checklist ─── */
server.tool(
  "generate_onboarding_checklist",
  "Generate a comprehensive vendor onboarding checklist tailored to the vendor's industry and contract scope. Returns required documents, compliance items, and verification steps.",
  {
    industry: z.enum([
      "construction", "technology", "healthcare", "manufacturing",
      "financial-services", "transportation", "energy",
      "professional-services", "food-service", "real-estate", "other",
    ]).describe("Vendor's primary industry"),
    contractValue: z.enum(["under_10k", "10k_100k", "100k_500k", "over_500k"]).describe("Estimated annual contract value"),
    handlesData: z.boolean().optional().describe("Will vendor handle sensitive/personal data?"),
    onSiteWork: z.boolean().optional().describe("Will vendor perform on-site work?"),
    subcontractors: z.boolean().optional().describe("Will vendor use subcontractors?"),
  },
  async (params) => {
    const items = [...ONBOARDING_ITEMS["general"]];

    // Add industry-specific items
    if (ONBOARDING_ITEMS[params.industry]) {
      items.push(...ONBOARDING_ITEMS[params.industry]);
    }

    // Add conditional items
    if (params.handlesData) {
      items.push("Data processing agreement (DPA)");
      items.push("Privacy impact assessment");
      items.push("Data breach notification procedures");
      if (params.industry !== "technology") items.push("Cyber liability insurance certificate");
    }
    if (params.onSiteWork) {
      items.push("Site-specific safety plan");
      items.push("Proof of worker safety training");
      items.push("Vehicle insurance (if driving on-site)");
      items.push("Visitor/contractor badge procedure acknowledgment");
    }
    if (params.subcontractors) {
      items.push("Subcontractor management plan");
      items.push("Flow-down requirements acknowledgment");
      items.push("Subcontractor insurance requirements");
    }

    // Add tier-based items
    const tier = params.contractValue;
    if (tier === "100k_500k" || tier === "over_500k") {
      items.push("Financial statements (last 2 years)");
      items.push("Performance bond");
      items.push("Detailed project plan / statement of work");
    }
    if (tier === "over_500k") {
      items.push("Audited financial statements (last 3 years)");
      items.push("Board of directors / ownership structure");
      items.push("Litigation history disclosure");
      items.push("Business continuity / disaster recovery plan");
    }

    // Deduplicate
    const unique = [...new Set(items)];

    return {
      content: [{
        type: "text" as const,
        text: JSON.stringify({
          industry: params.industry,
          contractTier: params.contractValue,
          totalItems: unique.length,
          checklist: unique.map((item, i) => ({ id: i + 1, item, status: "pending" })),
          notes: [
            "Items marked 'pending' need vendor submission",
            "Verify all documents are current (within 12 months)",
            "COI must list your company as additional insured",
            tier === "over_500k" ? "High-value contract — consider on-site audit before engagement" : null,
          ].filter(Boolean),
          poweredBy: "VendorShield (https://vendorshield.app)",
        }, null, 2),
      }],
    };
  }
);

/* ─── Tool 3: Compare Vendors ─── */
server.tool(
  "compare_vendors",
  "Compare multiple vendors side by side on risk factors, compliance posture, and overall suitability. Provide 2-5 vendor profiles and get a ranked comparison with recommendation.",
  {
    vendors: z.array(z.object({
      name: z.string().describe("Vendor company name"),
      industry: z.string().describe("Vendor industry"),
      yearsInBusiness: z.number().describe("Years in operation"),
      annualRevenue: z.enum(["under_1m", "1m_10m", "10m_50m", "over_50m", "unknown"]),
      hasInsurance: z.enum(["none", "basic", "comprehensive"]),
      hasLicenses: z.enum(["none", "some", "full"]),
      safetyRating: z.enum(["poor", "fair", "good", "excellent"]).optional(),
      cyberPosture: z.enum(["none", "basic", "soc2", "comprehensive"]).optional(),
      pastViolations: z.boolean().optional(),
      priceCompetitiveness: z.enum(["lowest", "competitive", "premium", "highest"]).optional(),
    })).min(2).max(5).describe("Array of vendor profiles to compare"),
  },
  async ({ vendors }) => {
    const scored = vendors.map((v) => {
      let risk = 0;
      // Revenue
      const revScores: Record<string, number> = { under_1m: 25, "1m_10m": 15, "10m_50m": 8, over_50m: 3, unknown: 20 };
      risk += revScores[v.annualRevenue] || 15;
      // Years
      if (v.yearsInBusiness < 2) risk += 25;
      else if (v.yearsInBusiness < 5) risk += 15;
      else if (v.yearsInBusiness < 10) risk += 8;
      else risk += 3;
      // Insurance
      const insScores: Record<string, number> = { none: 35, basic: 15, comprehensive: 3 };
      risk += insScores[v.hasInsurance] || 15;
      // Licenses
      const licScores: Record<string, number> = { none: 30, some: 12, full: 3 };
      risk += licScores[v.hasLicenses] || 12;
      // Safety
      const safeScores: Record<string, number> = { poor: 20, fair: 12, good: 5, excellent: 2 };
      if (v.safetyRating) risk += safeScores[v.safetyRating] || 10;
      // Cyber
      const cyberScores: Record<string, number> = { none: 20, basic: 12, soc2: 5, comprehensive: 2 };
      if (v.cyberPosture) risk += cyberScores[v.cyberPosture] || 12;
      // Violations
      if (v.pastViolations) risk += 20;

      const riskScore = Math.min(risk, 100);
      const suitability = 100 - riskScore;

      return {
        name: v.name,
        riskScore,
        suitabilityScore: suitability,
        rating: riskScore <= 20 ? "Excellent" : riskScore <= 40 ? "Good" : riskScore <= 60 ? "Fair" : "Poor",
        strengths: [
          v.hasInsurance === "comprehensive" ? "Comprehensive insurance" : null,
          v.hasLicenses === "full" ? "Fully licensed" : null,
          v.yearsInBusiness >= 10 ? "Established business (10+ years)" : null,
          v.safetyRating === "excellent" ? "Excellent safety record" : null,
          v.cyberPosture === "comprehensive" || v.cyberPosture === "soc2" ? "Strong cybersecurity" : null,
          v.annualRevenue === "over_50m" || v.annualRevenue === "10m_50m" ? "Strong financials" : null,
        ].filter(Boolean),
        concerns: [
          v.hasInsurance === "none" ? "No insurance coverage" : null,
          v.hasLicenses === "none" ? "Missing required licenses" : null,
          v.yearsInBusiness < 2 ? "Very new business" : null,
          v.pastViolations ? "Past regulatory violations" : null,
          v.cyberPosture === "none" ? "No cybersecurity program" : null,
          v.annualRevenue === "under_1m" || v.annualRevenue === "unknown" ? "Financial stability unclear" : null,
        ].filter(Boolean),
        priceCompetitiveness: v.priceCompetitiveness || "not_provided",
      };
    });

    scored.sort((a, b) => a.riskScore - b.riskScore);

    return {
      content: [{
        type: "text" as const,
        text: JSON.stringify({
          vendorCount: scored.length,
          ranking: scored.map((v, i) => ({ rank: i + 1, ...v })),
          recommendation: `${scored[0].name} is the recommended vendor with the lowest risk score (${scored[0].riskScore}/100). ${scored[0].concerns.length > 0 ? `Note: ${scored[0].concerns.join(", ")}.` : "No significant concerns identified."}`,
          poweredBy: "VendorShield (https://vendorshield.app)",
        }, null, 2),
      }],
    };
  }
);

/* ─── Tool 4: List Industries ─── */
server.tool(
  "list_industries",
  "List all supported industries with their risk multipliers and key risk factors for vendor assessment.",
  {},
  async () => {
    const industries = Object.entries(INDUSTRY_RISK).map(([id, data]) => ({
      id,
      riskMultiplier: data.multiplier,
      keyRiskFactors: data.factors,
    }));
    return {
      content: [{
        type: "text" as const,
        text: JSON.stringify({ industries, totalIndustries: industries.length }, null, 2),
      }],
    };
  }
);

/* ─── Start ─── */
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
main().catch(console.error);
