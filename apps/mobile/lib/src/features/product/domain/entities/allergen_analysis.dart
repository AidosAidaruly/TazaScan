enum AllergenAnalysisStatus { completed, needsReview, insufficientData }

enum AllergenAnalysisMode { rules, hybrid }

enum AllergenStatement { direct, precautionary, ambiguous }

enum AllergenDetectionMethod { rule, nlp, both }

enum AllergenEvidenceRole { mention, qualifier, context }

enum AllergenSourceField { original, russianSource, ingredientArray }

enum AllergenInputCoverage {
  unavailable,
  recognizedVocabulary,
  partialOrUncertain,
  unrecognized,
}

enum AllergenObservedScript { latin, cyrillic, other }

enum AllergenLanguageSupport { limited }

extension type const AllergenCategoryId(String value) {}

extension type const AllergenReasonCode(String value) {}

class AllergenAnalysis {
  const AllergenAnalysis({
    required this.productId,
    required this.inputRevision,
    required this.mode,
    required this.methodologyVersion,
    required this.status,
    required this.reasons,
    required this.findings,
    required this.coverage,
  });

  final String productId;
  final String inputRevision;
  final AllergenAnalysisMode mode;
  final String methodologyVersion;
  final AllergenAnalysisStatus status;
  final List<AllergenReasonCode> reasons;
  final List<AllergenFinding> findings;
  final AllergenCoverage coverage;
}

class AllergenFinding {
  const AllergenFinding({
    required this.categoryId,
    required this.statement,
    required this.method,
    required this.methodologyVersion,
    required this.evidence,
  });

  final AllergenCategoryId categoryId;
  final AllergenStatement statement;
  final AllergenDetectionMethod method;
  final String methodologyVersion;
  final List<AllergenEvidence> evidence;
}

class AllergenEvidence {
  const AllergenEvidence({
    required this.quote,
    required this.role,
    required this.field,
    required this.start,
    required this.end,
    this.index,
  });

  final String quote;
  final AllergenEvidenceRole role;
  final AllergenSourceField field;
  final int? index;

  /// Half-open UTF-16 range in the original field or array entry.
  final int start;
  final int end;
}

class AllergenCoverage {
  const AllergenCoverage({
    required this.categoryIds,
    required this.languageCapabilities,
    required this.input,
    required this.sourceField,
    required this.languageHints,
    required this.observedScripts,
  });

  final List<AllergenCategoryId> categoryIds;
  final List<AllergenLanguageCapability> languageCapabilities;
  final AllergenInputCoverage input;
  final AllergenSourceField? sourceField;
  final List<String> languageHints;
  final List<AllergenObservedScript> observedScripts;
}

class AllergenLanguageCapability {
  const AllergenLanguageCapability({
    required this.language,
    required this.support,
  });

  final String language;
  final AllergenLanguageSupport support;
}
