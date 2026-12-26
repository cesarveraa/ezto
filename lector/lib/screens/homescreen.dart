import 'package:material_ui/material_ui.dart';

import '../services/api.dart';
import 'access_nfc_screen.dart';
import 'link_nfc_screen.dart';
import 'membership_payment_screen.dart';
import 'productos.dart';

class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final cobra = Api.yo.nivel >= 2;
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Align(
              alignment: Alignment.topRight,
              child: IconButton(
                icon: const Icon(Icons.logout, color: Colors.white70),
                tooltip: 'Cerrar sesión',
                onPressed: Api.yo.salir,
              ),
            ),
            Expanded(
              child: Center(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.fromLTRB(32, 0, 32, 48),
                  child: Column(
                    children: [
                      const Icon(Icons.nfc, size: 100, color: Colors.tealAccent),
                      const SizedBox(height: 30),
                      const Text('Control de Acceso NFC', style: TextStyle(fontSize: 24, color: Colors.white)),
                      const SizedBox(height: 6),
                      Text('${Api.yo.usuario?['gym_name']}', textAlign: TextAlign.center, style: const TextStyle(color: Colors.white70)),
                      const SizedBox(height: 40),
                      const _Boton('Escanear para acceso', Icons.login, Colors.tealAccent, AccessNfcScreen()),
                      const _Boton('Vincular nueva tarjeta', Icons.link, Colors.tealAccent, LinkNfcScreen()),
                      if (cobra) ...const [
                        _Boton('Pagar membresía', Icons.card_membership, Colors.orangeAccent, MembershipPaymentScreen()),
                        _Boton('Pagar productos', Icons.shopping_cart, Colors.orangeAccent, ProductPaymentScreen()),
                      ],
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Boton extends StatelessWidget {
  const _Boton(this.texto, this.icono, this.color, this.pantalla);
  final String texto;
  final IconData icono;
  final Color color;
  final Widget pantalla;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 20),
        child: ElevatedButton.icon(
          icon: Icon(icono),
          label: Text(texto),
          style: ElevatedButton.styleFrom(
            backgroundColor: color,
            fixedSize: const Size.fromWidth(250),
            minimumSize: const Size(250, 52),
          ),
          onPressed: () => Navigator.push(context, MaterialPageRoute<void>(builder: (_) => pantalla)),
        ),
      );
}
