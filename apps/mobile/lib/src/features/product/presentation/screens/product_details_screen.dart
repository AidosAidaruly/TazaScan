import 'package:flutter/material.dart';
import 'package:project/src/core/errors/app_exception.dart';
import 'package:project/src/core/localization/taza_localizations.dart';
import 'package:project/src/core/network/api_client.dart';
import 'package:project/src/core/widgets/responsive_page.dart';
import 'package:project/src/features/favorites/data/datasources/favorites_local_data_source.dart';
import 'package:project/src/features/favorites/data/repositories/local_favorites_repository.dart';
import 'package:project/src/features/history/data/datasources/history_local_data_source.dart';
import 'package:project/src/features/history/data/repositories/local_history_repository.dart';
import 'package:project/src/features/product/data/repositories/http_allergen_analysis_repository.dart';
import 'package:project/src/features/product/data/repositories/http_product_repository.dart';
import 'package:project/src/features/product/domain/entities/allergen_analysis.dart';
import 'package:project/src/features/product/domain/entities/taza_score_preview.dart';
import 'package:project/src/features/product/domain/entities/product.dart';
import 'package:project/src/features/product/domain/repositories/allergen_analysis_repository.dart';
import 'package:project/src/features/product/domain/services/product_service.dart';
import 'package:project/src/features/product/presentation/widgets/allergen_analysis_section.dart';
import 'package:project/src/features/product/presentation/widgets/expandable_technical_details.dart';
import 'package:project/src/features/product/presentation/widgets/halal_check_card.dart';
import 'package:project/src/features/product/presentation/widgets/nutrition_score_details_section.dart';
import 'package:project/src/features/product/presentation/widgets/product_disclaimer.dart';
import 'package:project/src/features/product/presentation/widgets/product_data_reliability_section.dart';
import 'package:project/src/features/product/presentation/widgets/product_hero_card.dart';
import 'package:project/src/features/product/presentation/widgets/product_info_section.dart';
import 'package:project/src/features/product/presentation/widgets/product_nutrition_section.dart';
import 'package:project/src/features/product/presentation/widgets/product_score_summary_card.dart';
import 'package:project/src/features/product/presentation/widgets/taza_score_beta_card.dart';
import 'package:shared_preferences/shared_preferences.dart';

class ProductDetailsScreen extends StatefulWidget {
  const ProductDetailsScreen({
    required this.product,
    this.refreshFromNetwork = false,
    this.productService,
    this.allergenAnalysisRepository,
    this.enableTazaScorePreview = true,
    super.key,
  });

  final Product product;
  final bool refreshFromNetwork;
  final ProductService? productService;
  final AllergenAnalysisRepository? allergenAnalysisRepository;
  final bool enableTazaScorePreview;

  @override
  State<ProductDetailsScreen> createState() => _ProductDetailsScreenState();
}

class _ProductDetailsScreenState extends State<ProductDetailsScreen> {
  late Product _product;
  bool _isFavorite = false;
  bool _isOfflineData = false;
  bool _isTazaScorePreviewLoading = false;
  TazaScorePreviewData? _tazaScorePreviewData;
  Object? _tazaScorePreviewError;
  LocalFavoritesRepository? _favoritesRepository;
  LocalHistoryRepository? _historyRepository;
  ApiClient? _allergenClient;
  AllergenAnalysis? _allergenAnalysis;
  AppException? _allergenError;
  int _productGeneration = 0;
  int _allergenRequest = 0;

  @override
  void initState() {
    super.initState();
    _showSelectedProduct();
  }

  @override
  void didUpdateWidget(covariant ProductDetailsScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.product.id != widget.product.id) {
      _showSelectedProduct();
    } else if (oldWidget.allergenAnalysisRepository !=
        widget.allergenAnalysisRepository) {
      _loadAllergenAnalysis();
    }
  }

  @override
  void dispose() {
    _allergenClient?.close();
    super.dispose();
  }

  void _showSelectedProduct() {
    _productGeneration++;
    _product = widget.product;
    _isFavorite = false;
    _tazaScorePreviewData = widget.product.tazaScore;
    _isTazaScorePreviewLoading = false;
    _tazaScorePreviewError = null;
    _isOfflineData = widget.refreshFromNetwork;
    _loadAllergenAnalysis();
    _initLocalState();
    if (widget.enableTazaScorePreview && _tazaScorePreviewData == null) {
      _loadTazaScorePreview();
    }
    if (widget.refreshFromNetwork) {
      _refreshProduct();
    }
  }

  Future<void> _loadAllergenAnalysis() async {
    final request = ++_allergenRequest;
    final productId = _product.id;
    setState(() {
      _allergenAnalysis = null;
      _allergenError = null;
    });
    try {
      final repository =
          widget.allergenAnalysisRepository ??
          HttpAllergenAnalysisRepository(_allergenClient ??= ApiClient());
      final result = await repository.findByProductId(productId);
      if (result.productId != productId) {
        throw const InvalidResponseException('Unexpected analysis product ID');
      }
      if (!mounted || request != _allergenRequest) return;
      setState(() => _allergenAnalysis = result);
    } catch (error) {
      if (!mounted || request != _allergenRequest) return;
      setState(() {
        _allergenError = error is AppException
            ? error
            : const UnknownAppException('Allergen analysis unavailable');
      });
    }
  }

  Future<void> _initLocalState() async {
    final product = _product;
    final generation = _productGeneration;
    final preferences = await SharedPreferences.getInstance();
    final favoritesRepository = LocalFavoritesRepository(
      FavoritesLocalDataSource(preferences),
    );
    final historyRepository = LocalHistoryRepository(
      HistoryLocalDataSource(preferences),
    );
    final isFavorite = await favoritesRepository.isFavorite(product.id);
    if (!_isCurrentProduct(generation)) return;
    await historyRepository.saveViewedProduct(_product);

    if (!_isCurrentProduct(generation) || _product.id != product.id) return;
    setState(() {
      _favoritesRepository = favoritesRepository;
      _historyRepository = historyRepository;
      _isFavorite = isFavorite;
    });
  }

  Future<void> _refreshProduct() async {
    final generation = _productGeneration;
    try {
      final service =
          widget.productService ??
          ProductService(HttpProductRepository(ApiClient()));
      final freshProduct = await service.findByBarcode(_product.barcode);
      if (!_isCurrentProduct(generation)) return;
      final changedId = _product.id != freshProduct.id;
      if (!changedId) {
        await _historyRepository?.saveViewedProduct(freshProduct);
      }

      if (!_isCurrentProduct(generation)) return;
      setState(() {
        if (changedId) {
          _productGeneration++;
          _isFavorite = false;
          _isTazaScorePreviewLoading = false;
          _tazaScorePreviewError = null;
        }
        _product = freshProduct;
        _tazaScorePreviewData = freshProduct.tazaScore;
        _isOfflineData = false;
      });
      if (changedId) {
        _loadAllergenAnalysis();
        _initLocalState();
      }
      if (widget.enableTazaScorePreview && _tazaScorePreviewData == null) {
        await _loadTazaScorePreview();
      }
    } on NetworkException {
      _setOfflineData(true, generation);
    } on RequestTimeoutException {
      // No response arrived in time: treated like a lost connection.
      _setOfflineData(true, generation);
    } catch (_) {
      // 404, HTTP/server errors and unexpected errors: the server answered (or the cause is
      // unknown), so this is not an offline state. Keep the shown data without the offline
      // notice; nothing escapes the screen and no error text is shown.
      _setOfflineData(false, generation);
    }
  }

  /// Offline only describes genuine connection failures, never HTTP errors.
  void _setOfflineData(bool isOffline, int generation) {
    if (!_isCurrentProduct(generation)) return;
    setState(() {
      _isOfflineData = isOffline;
    });
  }

  bool _isCurrentProduct(int generation) =>
      mounted && generation == _productGeneration;

  Future<void> _toggleFavorite() async {
    final repository = _favoritesRepository;
    if (repository == null) return;
    final generation = _productGeneration;
    final productId = _product.id;

    if (_isFavorite) {
      await repository.remove(_product.id);
    } else {
      await repository.add(_product);
    }

    if (!_isCurrentProduct(generation) || _product.id != productId) return;
    setState(() {
      _isFavorite = !_isFavorite;
    });
  }

  Future<void> _loadTazaScorePreview() async {
    final generation = _productGeneration;
    final productId = _product.id;
    setState(() {
      _isTazaScorePreviewLoading = _tazaScorePreviewData == null;
      _tazaScorePreviewError = null;
    });

    try {
      final service =
          widget.productService ??
          ProductService(HttpProductRepository(ApiClient()));
      final preview = await service.previewScore(productId);

      if (!_isCurrentProduct(generation) || _product.id != productId) return;
      setState(() {
        _tazaScorePreviewData = preview;
        _isTazaScorePreviewLoading = false;
      });
    } catch (error) {
      if (!_isCurrentProduct(generation) || _product.id != productId) return;
      setState(() {
        if (_tazaScorePreviewData == null) {
          _tazaScorePreviewError = error;
        }
        _isTazaScorePreviewLoading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(context.t.productDetails),
        actions: [
          IconButton(
            tooltip: _isFavorite
                ? context.t.pick(
                    ru: 'Убрать из избранного',
                    kk: 'Таңдаулылардан алып тастау',
                  )
                : context.t.pick(
                    ru: 'Добавить в избранное',
                    kk: 'Таңдаулыларға қосу',
                  ),
            onPressed: _toggleFavorite,
            icon: Icon(
              _isFavorite ? Icons.favorite_rounded : Icons.favorite_border,
            ),
          ),
        ],
      ),
      body: ResponsivePage(
        child: ListView(
          children: [
            if (_isOfflineData) ...[
              const _OfflineNotice(),
              const SizedBox(height: 12),
            ],
            ProductHeroCard(
              product: _product,
              showScore: !widget.enableTazaScorePreview,
            ),
            const SizedBox(height: 16),
            if (widget.enableTazaScorePreview)
              TazaScoreBetaCard(
                data: _tazaScorePreviewData,
                isLoading: _isTazaScorePreviewLoading,
                errorMessage: _tazaScorePreviewError?.toString(),
                onRetry: _loadTazaScorePreview,
                legacyScore: _product.nutritionScore,
              )
            else
              ProductScoreSummaryCard(product: _product),
            const SizedBox(height: 16),
            AllergenAnalysisSection(
              key: ValueKey(_product.id),
              analysis: _allergenAnalysis,
              error: _allergenError,
              onRetry: _loadAllergenAnalysis,
            ),
            const SizedBox(height: 16),
            HalalCheckCard(halalCheck: _product.halalCheck),
            const SizedBox(height: 24),
            ProductNutritionSection(product: _product),
            if (!widget.enableTazaScorePreview) ...[
              const SizedBox(height: 24),
              NutritionScoreDetailsSection(score: _product.nutritionScore),
            ],
            const SizedBox(height: 16),
            ProductInfoSection(product: _product),
            const SizedBox(height: 16),
            ProductDataReliabilitySection(product: _product),
            const SizedBox(height: 16),
            if (!widget.enableTazaScorePreview)
              ExpandableTechnicalDetails(
                score: _product.nutritionScore,
                barcode: _product.barcode,
              ),
            const SizedBox(height: 18),
            const ProductDisclaimer(),
          ],
        ),
      ),
    );
  }
}

class _OfflineNotice extends StatelessWidget {
  const _OfflineNotice();

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Theme.of(context).colorScheme.secondaryContainer,
      borderRadius: BorderRadius.circular(8),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Text(
          context.t.pick(
            ru: 'Офлайн-данные. Мы обновим детали, когда появится интернет.',
            kk: 'Офлайн деректер. Интернет пайда болғанда мәліметтер жаңартылады.',
          ),
        ),
      ),
    );
  }
}
