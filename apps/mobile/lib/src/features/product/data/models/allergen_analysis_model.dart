import 'package:project/src/features/product/domain/entities/allergen_analysis.dart';

abstract final class AllergenAnalysisModel {
  static AllergenAnalysis fromResponse(Map<String, dynamic> response) {
    if (response.containsKey('error')) {
      throw const FormatException('Unexpected analysis error envelope');
    }
    final json = _object(response['data']);
    final status = _enum(json['status'], const {
      'completed': AllergenAnalysisStatus.completed,
      'needs_review': AllergenAnalysisStatus.needsReview,
      'insufficient_data': AllergenAnalysisStatus.insufficientData,
    });
    final coverage = _coverage(_object(json['coverage']));
    final reasons = _list(json['reasons'], (v) => AllergenReasonCode(_text(v)));
    final findings = _list(json['findings'], (v) => _finding(_object(v)));
    final insufficient = status == AllergenAnalysisStatus.insufficientData;
    final completed = status == AllergenAnalysisStatus.completed;
    if ((coverage.input == AllergenInputCoverage.unavailable) != insufficient ||
        (coverage.sourceField == null) != insufficient ||
        (completed &&
            coverage.input != AllergenInputCoverage.recognizedVocabulary) ||
        (completed ? reasons.isNotEmpty : reasons.isEmpty) ||
        (insufficient && findings.isNotEmpty) ||
        findings.any(
          (finding) =>
              !coverage.categoryIds.contains(finding.categoryId) ||
              (completed && finding.statement == AllergenStatement.ambiguous),
        )) {
      throw const FormatException('Inconsistent allergen analysis result');
    }

    return AllergenAnalysis(
      productId: _text(json['productId']),
      inputRevision: _text(json['inputRevision']),
      mode: _enum(json['mode'], const {
        'rules': AllergenAnalysisMode.rules,
        'hybrid': AllergenAnalysisMode.hybrid,
      }),
      methodologyVersion: _text(json['methodologyVersion']),
      status: status,
      reasons: reasons,
      findings: findings,
      coverage: coverage,
    );
  }

  static AllergenFinding _finding(Map<String, dynamic> json) {
    final statement = _enum(json['statement'], const {
      'direct': AllergenStatement.direct,
      'precautionary': AllergenStatement.precautionary,
      'ambiguous': AllergenStatement.ambiguous,
    });
    final evidence = _list(json['evidence'], (v) => _evidence(_object(v)));
    if (evidence.isEmpty ||
        evidence.first.role != AllergenEvidenceRole.mention ||
        (statement == AllergenStatement.precautionary &&
            (evidence.length < 2 ||
                evidence[1].role != AllergenEvidenceRole.qualifier))) {
      throw const FormatException('Missing required allergen evidence');
    }
    return AllergenFinding(
      categoryId: AllergenCategoryId(_text(json['categoryId'])),
      statement: statement,
      method: _enum(json['method'], const {
        'rule': AllergenDetectionMethod.rule,
        'nlp': AllergenDetectionMethod.nlp,
        'both': AllergenDetectionMethod.both,
      }),
      methodologyVersion: _text(json['methodologyVersion']),
      evidence: evidence,
    );
  }

  static AllergenEvidence _evidence(Map<String, dynamic> json) {
    final field = _enum(json['field'], _fields);
    final index = json['index'];
    final start = json['start'];
    final end = json['end'];
    final quote = _text(json['quote']);
    if (start is! int ||
        end is! int ||
        start < 0 ||
        end <= start ||
        end - start != quote.length ||
        (field == AllergenSourceField.ingredientArray
            ? index is! int || index < 0
            : json.containsKey('index'))) {
      throw const FormatException('Invalid allergen evidence location');
    }
    return AllergenEvidence(
      field: field,
      index: index as int?,
      start: start,
      end: end,
      quote: quote,
      role: _enum(json['role'], const {
        'mention': AllergenEvidenceRole.mention,
        'qualifier': AllergenEvidenceRole.qualifier,
        'context': AllergenEvidenceRole.context,
      }),
    );
  }

  static AllergenCoverage _coverage(Map<String, dynamic> json) {
    final categories = _list(
      json['categoryIds'],
      (v) => AllergenCategoryId(_text(v)),
    );
    final languages = _list(json['languageCapabilities'], (value) {
      final entry = _object(value);
      return AllergenLanguageCapability(
        language: _text(entry['language']),
        support: _enum(entry['coverage'], const {
          'limited': AllergenLanguageSupport.limited,
        }),
      );
    });
    if (categories.isEmpty ||
        languages.isEmpty ||
        !json.containsKey('sourceField')) {
      throw const FormatException('Missing allergen coverage');
    }
    return AllergenCoverage(
      categoryIds: categories,
      languageCapabilities: languages,
      input: _enum(json['input'], const {
        'unavailable': AllergenInputCoverage.unavailable,
        'recognized_vocabulary': AllergenInputCoverage.recognizedVocabulary,
        'partial_or_uncertain': AllergenInputCoverage.partialOrUncertain,
        'unrecognized': AllergenInputCoverage.unrecognized,
      }),
      sourceField: json['sourceField'] == null
          ? null
          : _enum(json['sourceField'], _fields),
      languageHints: _list(json['languageHints'], _text),
      observedScripts: _list(
        json['observedScripts'],
        (v) => _enum(v, const {
          'latin': AllergenObservedScript.latin,
          'cyrillic': AllergenObservedScript.cyrillic,
          'other': AllergenObservedScript.other,
        }),
      ),
    );
  }

  static const _fields = {
    'ingredientsTextOriginal': AllergenSourceField.original,
    'ingredientsTextRu': AllergenSourceField.russianSource,
    'ingredients': AllergenSourceField.ingredientArray,
  };

  static Map<String, dynamic> _object(Object? value) =>
      value is Map<String, dynamic>
      ? value
      : throw const FormatException('Expected JSON object');

  static String _text(Object? value) =>
      value is String && value.trim().isNotEmpty
      ? value
      : throw const FormatException('Expected non-empty string');

  static List<T> _list<T>(Object? value, T Function(Object?) parse) =>
      value is List
      ? List<T>.unmodifiable(value.map(parse))
      : throw const FormatException('Expected JSON array');

  static T _enum<T extends Enum>(Object? value, Map<String, T> values) =>
      values[value] ?? (throw const FormatException('Unknown analysis value'));
}
