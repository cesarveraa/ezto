import 'package:material_ui/material_ui.dart';

import '../services/api.dart';
import 'piezas.dart';

class MembershipPaymentScreen extends StatefulWidget {
  const MembershipPaymentScreen({super.key});

  @override
  State<MembershipPaymentScreen> createState() => _MembershipPaymentScreenState();
}

class _MembershipPaymentScreenState extends State<MembershipPaymentScreen> {
  bool _cobrando = false;

  /// Con la tarjeta se sabe quién es, y con eso el servidor calcula su precio. Recién entonces se confirma.
  Future<void> _pagar(Map<String, dynamic> plan) async {
    final id = await pedirTarjeta(context, 'Acerca la tarjeta para pagar ${plan['name']}');
    if (id == null || !mounted) return;
    setState(() => _cobrando = true);
    try {
      final de = {'plan_id': plan['id'], 'nfc_id': id};
      final precio = await Api.yo.pedir('POST', '/memberships/quote', de) as Map<String, dynamic>;
      if (!mounted) return;
      final confirma = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: Text('¿Cobrar ${bs(precio['price'] as num)}?'),
          content: Text([
            '${precio['plan']}, ${_meses(precio['months'] as int)}.',
            if (precio['promotion'] != null) 'Promoción: ${precio['promotion']}.',
            'Se descuenta del saldo del miembro.',
          ].join('\n')),
          actions: [
            TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancelar')),
            TextButton(onPressed: () => Navigator.pop(context, true), child: const Text('Cobrar')),
          ],
        ),
      );
      if (confirma != true) return;
      final r = await Api.yo.pedir('POST', '/memberships/create', {...de, 'method': 'saldo'}) as Map<String, dynamic>;
      if (mounted) {
        await avisar(context, bien: true, titulo: 'Pago realizado', detalle: '${r['name']} ya tiene ${plan['name']}.\nLe quedan ${bs(r['balance'] as num)}.');
      }
    } on ErrorApi catch (e) {
      if (mounted) await avisar(context, bien: false, titulo: 'No se cobró', detalle: porQueNoSeCobro(e));
    } finally {
      if (mounted) setState(() => _cobrando = false);
    }
  }

  static String _meses(int n) => n == 1 ? '1 mes' : '$n meses';

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Pagar membresía')),
      body: Lista(
        ruta: '/plans',
        vacio: 'No hay planes para vender.',
        construir: (context, todos) {
          final planes = todos.where((p) => p['active'] == true).toList();
          return ListView.builder(
            padding: const EdgeInsets.symmetric(vertical: 10),
            itemCount: planes.length,
            itemBuilder: (_, i) {
              final plan = planes[i];
              return Card(
                color: Colors.black87,
                margin: const EdgeInsets.fromLTRB(10, 0, 10, 10),
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('${plan['name']}', style: const TextStyle(color: Colors.tealAccent, fontSize: 18)),
                      const SizedBox(height: 6),
                      Text('${plan['description']}', style: const TextStyle(color: Colors.white70)),
                      const SizedBox(height: 6),
                      for (final s in plan['services_offered'] as List) Text('- $s', style: const TextStyle(color: Colors.white60)),
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          Expanded(
                            child: Text('${bs(plan['price'] as num)}, ${_meses(plan['duration_months'] as int)}', style: const TextStyle(color: Colors.white, fontSize: 16)),
                          ),
                          ElevatedButton(onPressed: _cobrando ? null : () => _pagar(plan), child: const Text('Pagar')),
                        ],
                      ),
                    ],
                  ),
                ),
              );
            },
          );
        },
      ),
    );
  }
}
