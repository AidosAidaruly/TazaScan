import 'package:project/src/features/product/domain/entities/allergen_analysis.dart';

abstract interface class AllergenAnalysisRepository {
  Future<AllergenAnalysis> findByProductId(String productId);
}
