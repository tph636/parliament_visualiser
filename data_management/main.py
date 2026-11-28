import argparse
import importlib
import os

def main():
    parser = argparse.ArgumentParser(description="Data Management CLI")
    subparsers = parser.add_subparsers(dest="command", required=True)

    # Subcommand for downloading images
    parser_download_images = subparsers.add_parser('download_images', help='Download images from the web')
    parser_download_images.set_defaults(func='asset_tools.download_images.main')

    # Subcommand for downloading documents
    parser_download_documents = subparsers.add_parser('download_documents', help='Download PTK documents for all configured government years')
    parser_download_documents.set_defaults(func='asset_tools.download_documents.main')

    # Subcommand for updating member of parliament
    parser_update_member = subparsers.add_parser('update_member_of_parliament', help='Update member of parliament data')
    parser_update_member.add_argument('--person-ids', nargs='*', type=int, default=None,
                                      help='Refresh only these member ids (default: full scan)')
    parser_update_member.set_defaults(func='db_ops.update_member_of_parliament.main')

    # Subcommand for updating governments
    parser_update_governments = subparsers.add_parser('update_governments', help='Update governments table')
    parser_update_governments.set_defaults(func='db_ops.update_governments.main')

    # Subcommand for fetching only new members
    parser_update_new_members = subparsers.add_parser('update_new_members', help='Fetch data for members not yet in the database')
    parser_update_new_members.set_defaults(func='db_ops.update_new_members.main')

    # Subcommand for updating government rosters
    parser_update_gov_members = subparsers.add_parser('update_government_members', help='Update government member rosters')
    parser_update_gov_members.set_defaults(func='db_ops.update_government_members.main')

    # Subcommand for updating seating of parliament
    parser_update_seating = subparsers.add_parser('update_seating_of_parliament', help='Update seating of parliament data')
    parser_update_seating.set_defaults(func='db_ops.update_seating_of_parliament.main')

    # Subcommand for updating the manual seating plans
    parser_update_seating_plan = subparsers.add_parser('update_seating_plan', help='Load manual seating plan files into the database')
    parser_update_seating_plan.set_defaults(func='db_ops.update_seating_plan.main')

    # Subcommand for updating valihuudot
    parser_update_valihuudot = subparsers.add_parser('update_valihuudot', help='Update valihuudot data')
    parser_update_valihuudot.set_defaults(func='db_ops.update_valihuudot.main')

    # Subcommand for updating valihuudot
    parser_update_speeches = subparsers.add_parser('update_speeches', help='Update speeches data')
    parser_update_speeches.set_defaults(func='db_ops.update_speeches.main')

    # Subcommand for linking valihuudot to the speeches they interrupted
    parser_update_valihuuto_links = subparsers.add_parser('update_valihuuto_links', help='Link valihuudot to the speeches they were shouted over')
    parser_update_valihuuto_links.set_defaults(func='db_ops.update_valihuuto_links.main')

    # Parse and execute
    args = parser.parse_args()

    # Dynamically import and call the function
    module_path, func_name = args.func.rsplit('.', 1)
    module = importlib.import_module(module_path)
    func = getattr(module, func_name)
    func(args)

if __name__ == "__main__":
    main()