import 'package:project/src/features/product/data/models/allergen_analysis_model.dart';
import 'package:project/src/features/product/domain/entities/allergen_analysis.dart';

const allergenProductId = '3dd3f7fa-8828-4e5e-b6a8-586e6db89888';
const secondAllergenProductId = 'fdf6a188-8e69-40b4-92cb-14e8beca4363';

Map<String, dynamic> allergenResponse({
  String productId = allergenProductId,
  String status = 'completed',
  List<String>? reasons,
  List<Map<String, dynamic>> findings = const [],
}) => {
  'data': <String, dynamic>{
    'productId': productId,
    'inputRevision': 'sha-256-input-revision',
    'mode': 'rules',
    'methodologyVersion': 'rules-v2',
    'status': status,
    'reasons':
        reasons ??
        switch (status) {
          'needs_review' => ['source_equivalence_unverified'],
          'insufficient_data' => ['missing_ingredients'],
          _ => <String>[],
        },
    'findings': findings,
    'coverage': <String, dynamic>{
      'categoryIds': ['milk', 'soy', 'egg', 'gluten_cereals', 'peanut'],
      'languageCapabilities': [
        for (final language in ['en', 'ru', 'kk'])
          {'language': language, 'coverage': 'limited'},
      ],
      'input': switch (status) {
        'needs_review' => 'partial_or_uncertain',
        'insufficient_data' => 'unavailable',
        _ => 'recognized_vocabulary',
      },
      'sourceField': status == 'insufficient_data'
          ? null
          : 'ingredientsTextOriginal',
      'languageHints': status == 'insufficient_data'
          ? <String>[]
          : ['ru', 'unknown'],
      'observedScripts': status == 'insufficient_data'
          ? <String>[]
          : ['latin', 'cyrillic'],
    },
  },
};

AllergenAnalysis emptyAllergenAnalysis(String productId) =>
    AllergenAnalysisModel.fromResponse(allergenResponse(productId: productId));

Map<String, dynamic> allergenFinding({
  String category = 'milk',
  String statement = 'direct',
  String quote = 'МОЛОКО',
  String field = 'ingredientsTextOriginal',
}) => {
  'categoryId': category,
  'statement': statement,
  'method': 'rule',
  'methodologyVersion': 'rules-v2',
  'evidence': [
    allergenEvidence(quote, role: 'mention', field: field, start: 14),
    if (statement == 'precautionary')
      allergenEvidence('May contain', role: 'qualifier', field: field),
    allergenEvidence('Құрамы • контекст', role: 'context', field: field),
  ],
};

Map<String, dynamic> allergenEvidence(
  String quote, {
  required String role,
  required String field,
  int start = 0,
}) => {
  'quote': quote,
  'role': role,
  'field': field,
  if (field == 'ingredients') 'index': 2,
  'start': start,
  'end': start + quote.length,
};
