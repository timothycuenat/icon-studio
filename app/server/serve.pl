#!/usr/bin/perl
# Serveur local d'Icon Studio pour macOS (Perl est livré avec le système).
# Même contrat que serve.ps1 : fichiers de dist/, /api/library et /api/export.
use strict;
use warnings;
use Cwd qw(abs_path);
use File::Basename qw(dirname);
use File::Copy qw(copy);
use File::Path qw(make_path);
use IO::Socket::INET;
use JSON::PP;
use MIME::Base64 qw(decode_base64);

my $app     = dirname(dirname(abs_path(__FILE__)));
my $base    = $ENV{ICON_STUDIO_DIR} || dirname($app);    # la variable sert aux essais
my $dist    = "$app/dist";
my $library = $ENV{ICON_STUDIO_DIR} ? "$base/app/banque/library.json" : "$app/banque/library.json";
my $export  = "$base/output";

my $SEGMENT = qr/[a-z0-9][a-z0-9-]*/;
my %MIME = (
    html => 'text/html; charset=utf-8', js   => 'text/javascript; charset=utf-8',
    css  => 'text/css; charset=utf-8',  json => 'application/json; charset=utf-8',
    svg  => 'image/svg+xml',            png  => 'image/png',
    jpg  => 'image/jpeg',               webp => 'image/webp',
);

die "Dossier app/dist introuvable.\n" unless -f "$dist/index.html";

my ($server, $port);
for my $candidate (($ENV{ICON_STUDIO_PORT} || 4173) .. ($ENV{ICON_STUDIO_PORT} || 4173) + 10) {
    $server = IO::Socket::INET->new(LocalAddr => '127.0.0.1', LocalPort => $candidate, Listen => 32);
    if ($server) { $port = $candidate; last }
}
die "Aucun port libre.\n" unless $server;

$| = 1;
$SIG{CHLD} = 'IGNORE';
my $url = "http://127.0.0.1:$port/";
print "Icon Studio : $url\nBanque : $library\nExport : $export\nFerme cette fenetre pour quitter.\n";
system('open', $url) if $^O eq 'darwin' && !$ENV{ICON_STUDIO_NOOPEN};

# un processus par connexion : une connexion ouverte et muette ne bloque pas les autres
while (1) {
    my $client = $server->accept or next;
    my $pid = fork;
    if (defined $pid && $pid == 0) {
        close $server;
        alarm 60;
        serve($client);
        exit 0;
    }
    close $client;
}

sub reply {
    my ($client, $status, $type, $body) = @_;
    print {$client} "HTTP/1.1 $status\r\nContent-Type: $type\r\nContent-Length: " . length($body)
        . "\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n", $body;
}

sub json_reply { reply($_[0], '200 OK', $MIME{json}, JSON::PP->new->utf8->encode($_[1])) }

sub slurp {
    open my $fh, '<:raw', $_[0] or die "Lecture impossible : $_[0]\n";
    local $/;
    return scalar <$fh>;
}

sub spit {
    open my $fh, '>:raw', $_[0] or die "Ecriture impossible : $_[0]\n";
    print {$fh} $_[1];
    close $fh or die "Ecriture impossible : $_[0]\n";
}

sub entries {
    opendir my $dh, $_[0] or return;
    return grep { $_ ne '.' && $_ ne '..' } readdir $dh;
}

sub exported {
    my @out;
    for my $dir (grep { /^$SEGMENT\z/ } entries($export)) {
        push @out, map { "$dir/$_" } grep { /^$SEGMENT\.png\z/ } entries("$export/$dir");
    }
    return @out;
}

sub write_export {
    my ($data) = @_;
    for my $file (@{ $data->{files} || [] }) {
        my ($dir, $name) = $file->{path} =~ m{^($SEGMENT)/($SEGMENT\.png)\z} or die "Chemin refuse.\n";
        make_path("$export/$dir");
        spit("$export/$dir/$name", decode_base64($file->{data}));
    }
    my %keep = map { $_ => 1 } @{ $data->{keep} || [] };
    unlink "$export/$_" for grep { !$keep{$_} } exported();
    rmdir "$export/$_" for entries($export);    # ne retire que les dossiers vides
}

sub serve {
    my ($client) = @_;
    binmode $client;
    my $line = <$client>;
    return unless defined $line;
    my ($method, $path) = $line =~ m{^(GET|PUT|POST) (\S+) HTTP/} or return;
    my %header;
    while (defined(my $h = <$client>)) {
        last if $h =~ /^\r?\n\z/;
        $header{ lc $1 } = $2 if $h =~ /^([^:]+):\s*(.*?)\r?\n\z/;
    }
    # seul le navigateur de cette machine, sur cette page, peut lire ou écrire
    my $local = qr/(?:127\.0\.0\.1|localhost):$port/;
    return reply($client, '403 Forbidden', 'text/plain', 'forbidden')
        if ($header{host} || '') !~ /^$local\z/
        || (defined $header{origin} && $header{origin} !~ m{^http://$local\z});

    my $body = '';
    my $length = $header{'content-length'} || 0;
    while (length($body) < $length) {
        read($client, $body, $length - length($body), length($body)) or last;
    }

    $path =~ s/\?.*//s;
    $path =~ s/%([0-9A-Fa-f]{2})/chr hex $1/ge;

    eval {
        if ($path eq '/api/export') {
            if ($method eq 'GET') { json_reply($client, { files => [ exported() ] }) }
            else {
                write_export(JSON::PP->new->utf8->decode($body));
                my $folder = $export;
                utf8::decode($folder);
                json_reply($client, { ok => JSON::PP::true, folder => $folder });
            }
        }
        elsif ($path eq '/api/library') {
            if ($method eq 'PUT') {
                my $parsed = JSON::PP->new->utf8->decode($body);
                die "Format refuse.\n" unless ($parsed->{version} || 0) == 1 && ref $parsed->{buttons} eq 'ARRAY';
                make_path(dirname($library));
                copy($library, "$library.bak") if -f $library;
                spit($library, $body);
                json_reply($client, { ok => JSON::PP::true });
            }
            else {
                reply($client, '200 OK', $MIME{json}, -f $library ? slurp($library) : '{"version":1,"buttons":[]}');
            }
        }
        else {
            my $rel = $path eq '/' ? '/index.html' : $path;
            if ($rel =~ /\.\./ || !-f "$dist$rel") { reply($client, '404 Not Found', 'text/plain', 'not found') }
            else {
                my ($ext) = $rel =~ /\.(\w+)\z/;
                reply($client, '200 OK', $MIME{ lc($ext || '') } || 'application/octet-stream', slurp("$dist$rel"));
            }
        }
        1;
    } or do {
        print "Erreur : $@";
        reply($client, '500 Internal Server Error', 'text/plain; charset=utf-8', "$@");
    };
}
