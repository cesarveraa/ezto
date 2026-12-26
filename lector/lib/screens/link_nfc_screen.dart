import 'package:material_ui/material_ui.dart';

import '../services/api.dart';
import 'piezas.dart';

class LinkNfcScreen extends StatefulWidget {
  const LinkNfcScreen({super.key});

  @override
  State<LinkNfcScreen> createState() => _LinkNfcScreenState();
}

class _LinkNfcScreenState extends State<LinkNfcScreen> {
  final _codigo = TextEditingController();
  bool _enviando = false;

  @override
  void dispose() {
    _codigo.dispose();
    super.dispose();
  }

  Future<void> _vincular() async {
    final codigo = _codigo.text.trim().toUpperCase();
    if (codigo.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Escribe el código de emparejamiento.')));
      return;
    }
    final id = await pedirTarjeta(context, 'Acerca la tarjeta nueva para vincularla');
    if (id == null || !mounted) return;
    setState(() => _enviando = true);
    try {
      final r = await Api.yo.pedir('POST', '/nfc/link', {'pairing_code': codigo, 'nfc_id': id}) as Map<String, dynamic>;
      _codigo.clear();
      if (mounted) await avisar(context, bien: true, titulo: 'Tarjeta vinculada', detalle: 'Ahora es la tarjeta de ${r['name']}.');
    } on ErrorApi catch (e) {
      if (mounted) await avisar(context, bien: false, titulo: 'No se vinculó', detalle: e.mensaje);
    } finally {
      if (mounted) setState(() => _enviando = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Vincular tarjeta NFC')),
      body: ListView(
        padding: const EdgeInsets.all(32),
        children: [
          const Text(
            'En el panel, abre Miembros y elige Vincular tarjeta. Escribe aquí el código que aparece:',
            style: TextStyle(color: Colors.white70, fontSize: 16),
          ),
          const SizedBox(height: 20),
          TextField(
            controller: _codigo,
            autocorrect: false,
            enableSuggestions: false,
            textCapitalization: TextCapitalization.characters,
            style: const TextStyle(color: Colors.white, fontSize: 28, letterSpacing: 6),
            decoration: const InputDecoration(
              labelText: 'Código de emparejamiento',
              labelStyle: TextStyle(fontSize: 16, letterSpacing: 0),
              enabledBorder: UnderlineInputBorder(borderSide: BorderSide(color: Colors.tealAccent)),
            ),
            onSubmitted: (_) => _vincular(),
          ),
          const SizedBox(height: 30),
          ElevatedButton(onPressed: _enviando ? null : _vincular, child: Text(_enviando ? 'Vinculando…' : 'Vincular tarjeta')),
        ],
      ),
    );
  }
}
