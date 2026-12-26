import 'dart:convert';

import 'package:material_ui/material_ui.dart';

import '../services/api.dart';
import 'piezas.dart';

class ProductPaymentScreen extends StatefulWidget {
  const ProductPaymentScreen({super.key});

  @override
  State<ProductPaymentScreen> createState() => _ProductPaymentScreenState();
}

class _ProductPaymentScreenState extends State<ProductPaymentScreen> {
  final _lista = GlobalKey<ListaState>();
  final Map<String, int> _cantidad = {};
  final Map<String, num> _precio = {};
  bool _cobrando = false;

  /// En centavos, para que la suma sea exacta.
  double get _total => _cantidad.entries.fold<int>(0, (n, e) => n + e.value * (_precio[e.key]! * 100).round()) / 100;

  void _cambiar(Map<String, dynamic> p, int cuanto) => setState(() {
        final id = p['id'] as String;
        final n = ((_cantidad[id] ?? 0) + cuanto).clamp(0, p['current_stock'] as int);
        _precio[id] = p['sale_price'] as num;
        n == 0 ? _cantidad.remove(id) : _cantidad[id] = n;
      });

  Future<void> _cobrar() async {
    final id = await pedirTarjeta(context, 'Acerca la tarjeta para pagar ${bs(_total)}');
    if (id == null || !mounted) return;
    setState(() => _cobrando = true);
    try {
      final r = await Api.yo.pedir('POST', '/purchases/create', {
        'nfc_id': id,
        'payment_method': 'saldo',
        'items': [for (final e in _cantidad.entries) {'product_id': e.key, 'quantity': e.value}],
      }) as Map<String, dynamic>;
      final saldo = r['balance'] as num?;
      if (mounted) {
        setState(() {
          _cantidad.clear();
          _cobrando = false;
        });
        await avisar(
          context,
          bien: true,
          titulo: saldo == null ? 'Venta por confirmar' : 'Compra realizada',
          detalle: '${r['client_name']}, ${bs(r['total_amount'] as num)}.\n${saldo == null ? 'El cobro se termina solo en un momento.' : 'Le quedan ${bs(saldo)}.'}',
        );
      }
    } on ErrorApi catch (e) {
      if (mounted) await avisar(context, bien: false, titulo: 'No se cobró', detalle: porQueNoSeCobro(e));
    } finally {
      if (mounted) setState(() => _cobrando = false);
      _lista.currentState?.actualizar();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Comprar productos')),
      body: Lista(
        key: _lista,
        ruta: '/products',
        vacio: 'No hay productos para vender.',
        construir: (context, todos) {
          final productos = todos.where((p) => p['status'] == 'activo' && (p['current_stock'] as int) > 0).toList();
          return ListView.builder(
            padding: const EdgeInsets.symmetric(vertical: 10),
            itemCount: productos.length,
            itemBuilder: (_, i) {
              final p = productos[i];
              final n = _cantidad[p['id']] ?? 0;
              return Card(
                color: Colors.black87,
                margin: const EdgeInsets.fromLTRB(10, 0, 10, 10),
                child: ListTile(
                  contentPadding: const EdgeInsets.fromLTRB(12, 4, 8, 4),
                  leading: SizedBox.square(dimension: 50, child: _foto(p['image'] as String?)),
                  title: Text('${p['name']}', style: const TextStyle(color: Colors.white)),
                  subtitle: Text('${bs(p['sale_price'] as num)}, quedan ${p['current_stock']}', style: const TextStyle(color: Colors.white70)),
                  trailing: n == 0
                      ? ElevatedButton(onPressed: () => _cambiar(p, 1), child: const Text('Agregar'))
                      : Row(mainAxisSize: MainAxisSize.min, children: [
                          IconButton(icon: const Icon(Icons.remove), tooltip: 'Uno menos de ${p['name']}', onPressed: () => _cambiar(p, -1)),
                          Text('$n', style: const TextStyle(color: Colors.white, fontSize: 16)),
                          IconButton(
                            icon: const Icon(Icons.add),
                            tooltip: 'Uno más de ${p['name']}',
                            onPressed: n < (p['current_stock'] as int) ? () => _cambiar(p, 1) : null,
                          ),
                        ]),
                ),
              );
            },
          );
        },
      ),
      bottomNavigationBar: _cantidad.isEmpty
          ? null
          : SafeArea(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: ElevatedButton.icon(
                  style: ElevatedButton.styleFrom(backgroundColor: Colors.orangeAccent, minimumSize: const Size.fromHeight(52)),
                  icon: const Icon(Icons.nfc),
                  label: Text(_cobrando ? 'Cobrando…' : 'Cobrar ${bs(_total)}'),
                  onPressed: _cobrando ? null : _cobrar,
                ),
              ),
            ),
    );
  }

  Widget _foto(String? imagen) => ClipRRect(
        borderRadius: BorderRadius.circular(6),
        child: imagen == null
            ? const ColoredBox(color: Color(0xFF2A2A2A), child: Icon(Icons.inventory_2_outlined, color: Colors.white38))
            : Image.memory(base64Decode(imagen.split(',').last), fit: BoxFit.cover, gaplessPlayback: true),
      );
}
