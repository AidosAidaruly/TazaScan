import 'package:project/src/core/errors/app_exception.dart';
import 'package:project/src/core/network/api_client.dart';
import 'package:project/src/features/product/data/models/allergen_analysis_model.dart';
import 'package:project/src/features/product/domain/entities/allergen_analysis.dart';
import 'package:project/src/features/product/domain/repositories/allergen_analysis_repository.dart';

class HttpAllergenAnalysisRepository implements AllergenAnalysisRepository {
  const HttpAllergenAnalysisRepository(this._client);

  final ApiClient _client;

  @override
  Future<AllergenAnalysis> findByProductId(String productId) async {
    final response = await _client.getJson(
      '/products/${Uri.encodeComponent(productId)}/allergen-analysis',
      includeOperationalError: true,
      requireValidUtf8: true,
    );
    try {
      final analysis = AllergenAnalysisModel.fromResponse(response);
      if (analysis.productId != productId) {
        throw const FormatException('Mismatched allergen analysis product ID');
      }
      return analysis;
    } on FormatException {
      throw const InvalidResponseException(
        'Некорректный ответ анализа аллергенов.',
      );
    }
  }
}
