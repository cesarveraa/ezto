import 'package:material_ui/material_ui.dart';

import '../services/api.dart';
import '../services/nfc_service.dart';

/// La ventana de «acerca la tarjeta». Devuelve el número, o null si se canceló.
Future<String?> pedirTarjeta(BuildContext context, String mensaje) => showDialog<String>(
      context: context,
      barrierDismissible: false,
      builder: (_) => _PedirTarjeta(mensaje),
    );

class _PedirTarjeta extends StatefulWidget {
  const _PedirTarjeta(this.mensaje);
  final String mensaje;

  @override
  State<_PedirTarjeta> createState() => _PedirTarjetaState();
}

class _PedirTarjetaState extends State<_PedirTarjeta> {
  EstadoNfc? _estado;
  bool _aMano = false;
  final _numero = TextEditingController();

  @override
  void initState() {
    super.initState();
    _esperar();
  }

  Future<void> _esperar() async {
    final estado = await NfcService.yo.estado();
    if (!mounted) return;
    setState(() {
      _estado = estado;
      _aMano = estado != EstadoNfc.lista;
    });
    while (mounted && !_aMano) {
      final id = await NfcService.yo.leer();
      if (id != null && mounted && !_aMano) return Navigator.pop(context, id);
      await Future<void>.delayed(const Duration(milliseconds: 200));
    }
  }

  @override
  void dispose() {
    NfcService.yo.cancelar();
    _numero.dispose();
    super.dispose();
  }

  void _usar() {
    final numero = _numero.text.trim();
    if (numero.isNotEmpty) Navigator.pop(context, numero);
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      scrollable: true,
      content: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(Icons.nfc, size: 80, color: Colors.tealAccent),
          const SizedBox(height: 20),
          Text(widget.mensaje, textAlign: TextAlign.center, style: const TextStyle(color: Colors.white, fontSize: 16)),
          const SizedBox(height: 20),
          if (_aMano) ...[
            if (_estado != EstadoNfc.lista)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: Text(
                  _estado == EstadoNfc.apagada
                      ? 'El NFC de este teléfono está apagado. Enciéndelo o escribe el número.'
                      : 'Este teléfono no tiene NFC. Escribe el número de la tarjeta.',
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: Colors.white70),
                ),
              ),
            TextField(
              controller: _numero,
              autofocus: true,
              autocorrect: false,
              textCapitalization: TextCapitalization.characters,
              decoration: const InputDecoration(labelText: 'Número de la tarjeta'),
              onSubmitted: (_) => _usar(),
            ),
          ] else
            const CircularProgressIndicator(color: Colors.tealAccent),
        ],
      ),
      actionsOverflowButtonSpacing: 4,
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancelar')),
        if (_aMano)
          TextButton(onPressed: _usar, child: const Text('Usar este número'))
        else if (_estado != null)
          TextButton(
            onPressed: () {
              setState(() => _aMano = true);
              NfcService.yo.cancelar();
            },
            child: const Text('Escribir el número'),
          ),
      ],
    );
  }
}

Future<void> avisar(BuildContext context, {required bool bien, required String titulo, required String detalle}) => showDialog<void>(
      context: context,
      builder: (context) => AlertDialog(
        icon: Icon(bien ? Icons.check_circle : Icons.error, size: 56, color: bien ? Colors.tealAccent : Colors.redAccent),
        title: Text(titulo, textAlign: TextAlign.center),
        content: Text(detalle, textAlign: TextAlign.center, style: const TextStyle(color: Colors.white70)),
        actions: [TextButton(onPressed: () => Navigator.pop(context), child: const Text('Listo'))],
      ),
    );

/// Qué decir cuando un cobro falla. Sin respuesta no se sabe si se cobró, y repetirlo podría cobrar dos veces.
String porQueNoSeCobro(ErrorApi e) => e.estado == 0
    ? 'Se cortó la conexión y no se sabe si se cobró. Revisa los pagos en el panel antes de repetir.'
    : e.mensaje;

/// Trae una lista del servidor y la muestra; si falla, deja volver a intentar.
class Lista extends StatefulWidget {
  const Lista({super.key, required this.ruta, required this.vacio, required this.construir});
  final String ruta;
  final String vacio;
  final Widget Function(BuildContext, List<Map<String, dynamic>>) construir;

  @override
  State<Lista> createState() => ListaState();
}

class ListaState extends State<Lista> {
  late Future<List<Map<String, dynamic>>> _datos = _traer();

  Future<List<Map<String, dynamic>>> _traer() async =>
      (await Api.yo.pedir('GET', widget.ruta) as List).cast<Map<String, dynamic>>();

  Future<void> actualizar() async {
    final datos = _traer();
    setState(() => _datos = datos);
    await datos.then((_) {}, onError: (_) {});
  }

  @override
  Widget build(BuildContext context) => FutureBuilder(
        future: _datos,
        builder: (context, r) {
          if (r.hasError) {
            return Center(
              child: Padding(
                padding: const EdgeInsets.all(32),
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  Text('${r.error}', textAlign: TextAlign.center, style: const TextStyle(color: Colors.white70)),
                  const SizedBox(height: 16),
                  ElevatedButton(onPressed: actualizar, child: const Text('Reintentar')),
                ]),
              ),
            );
          }
          if (!r.hasData) return const Center(child: CircularProgressIndicator(color: Colors.tealAccent));
          if (r.data!.isEmpty) {
            return Center(child: Text(widget.vacio, style: const TextStyle(color: Colors.white70)));
          }
          return RefreshIndicator(onRefresh: actualizar, child: widget.construir(context, r.data!));
        },
      );
}
